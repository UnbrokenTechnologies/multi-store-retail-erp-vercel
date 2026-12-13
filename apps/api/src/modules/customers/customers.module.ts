import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  activateOrRenewMembership,
  resolveMembershipStatus,
  type CustomerMembership,
  type MembershipPlan,
} from '@multi-store-retail-erp/promotion-engine';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { normalizePhoneKey } from '@multi-store-retail-erp/utils';
import { MembershipChargeSchema, MembershipPlanSchema } from '@multi-store-retail-erp/validation';
import { z } from 'zod';
import { AppCacheService } from '../../common/app-cache.service';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const CustomerSchema = z.object({
  name: z.string().min(2).max(150),
  phone: z.string().max(20).optional(),
  email: z.string().email().optional(),
  gstin: z.string().max(20).optional(),
  group: z.string().optional(),
});

const LoyaltySchema = z.object({
  pointsDelta: z.number().int().refine((v) => v !== 0, 'pointsDelta cannot be zero'),
});

const DEFAULT_MEMBERSHIP_PLAN: MembershipPlan = {
  id: 'plan-vip-annual',
  name: 'VIP Annual Membership (1 Year)',
  feeMinor: 49900,
  discountPercent: 10,
  validityYears: 1,
  maxDiscountMinor: null,
  minCartMinor: 0,
  active: true,
};

@Injectable()
export class CustomerMembershipService {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly cache: AppCacheService,
  ) {}

  async listPlans(tid: string): Promise<MembershipPlan[]> {
    return this.cache.getOrLoad(`customer:membership_plans:${tid}`, 20_000, async () => {
      const db = this.supabaseService.admin;
      const { data } = await db
        .from('settings')
        .select('value')
        .eq('tenant_id', tid)
        .eq('key', 'customer.membership_plans')
        .maybeSingle();

      const items = ((data?.value as { items?: MembershipPlan[] } | null)?.items ?? []).filter(Boolean);
      if (items.length > 0) {
        return items;
      }

      const seeded = [DEFAULT_MEMBERSHIP_PLAN];
      await db
        .from('settings')
        .upsert(
          { tenant_id: tid, key: 'customer.membership_plans', value: { items: seeded } },
          { onConflict: 'tenant_id,key' },
        );
      return seeded;
    });
  }

  async upsertPlan(
    tid: string,
    input: z.infer<typeof MembershipPlanSchema>,
  ): Promise<MembershipPlan> {
    const existing = await this.listPlans(tid);
    const id = input.id?.trim() || `plan-${Date.now().toString(36)}`;
    const plan: MembershipPlan = {
      id,
      name: input.name.trim(),
      feeMinor: input.feeMinor,
      discountPercent: input.discountPercent,
      validityYears: 1,
      maxDiscountMinor: input.maxDiscountMinor ?? null,
      minCartMinor: input.minCartMinor ?? 0,
      active: input.active,
    };

    const next = [...existing.filter((p) => p.id !== id), plan];
    await this.supabaseService.admin
      .from('settings')
      .upsert(
        { tenant_id: tid, key: 'customer.membership_plans', value: { items: next } },
        { onConflict: 'tenant_id,key' },
      );
    this.cache.invalidate(`customer:membership_plans:${tid}`);
    return plan;
  }

  async getMembershipsMap(tid: string): Promise<Record<string, CustomerMembership>> {
    return this.cache.getOrLoad(`customer:memberships:${tid}`, 20_000, async () => {
      const { data } = await this.supabaseService.admin
        .from('settings')
        .select('value')
        .eq('tenant_id', tid)
        .eq('key', 'customer.memberships')
        .maybeSingle();
      return ((data?.value ?? {}) as Record<string, CustomerMembership>);
    });
  }

  async getCustomerMembership(tid: string, customerId: string): Promise<CustomerMembership | null> {
    const map = await this.getMembershipsMap(tid);
    const raw = map[customerId];
    if (!raw) return null;
    const status = resolveMembershipStatus(raw);
    return {
      ...raw,
      status: status === 'none' ? 'expired' : status,
    };
  }

  async chargeAndActivate(params: {
    tid: string;
    customerId: string;
    planId: string;
    paymentMethod: string;
    paidFeeMinor: number;
    invoiceId?: string | null;
    actorEmployeeId: string;
    locationId?: string;
    expectedMode?: 'enroll' | 'renew';
  }) {
    const { tid, customerId, planId, paymentMethod, paidFeeMinor, invoiceId, actorEmployeeId } = params;
    const db = this.supabaseService.admin;

    const { data: customer } = await db
      .from('customers')
      .select('id, name')
      .eq('tenant_id', tid)
      .eq('id', customerId)
      .maybeSingle();
    if (!customer) {
      throw new NotFoundException(`Customer ${customerId} not found`);
    }

    const plans = await this.listPlans(tid);
    const plan = plans.find((p) => p.id === planId);
    if (!plan) {
      throw new NotFoundException(`Membership plan ${planId} not found`);
    }

    const map = { ...(await this.getMembershipsMap(tid)) };
    const existing = map[customerId] ?? null;

    if (params.expectedMode === 'enroll' && existing && resolveMembershipStatus(existing) === 'active') {
      throw new BadRequestException(
        `Customer already has an active membership until ${existing.expiresAt.slice(0, 10)}. Use Renew to extend by +1 year.`,
      );
    }

    let updated: CustomerMembership;
    try {
      updated = activateOrRenewMembership({
        existing,
        customerId,
        plan,
        paymentMethod,
        paidFeeMinor,
        invoiceId,
      });
    } catch (err) {
      throw new BadRequestException(err instanceof Error ? err.message : 'Membership activation failed');
    }

    map[customerId] = updated;
    await db
      .from('settings')
      .upsert({ tenant_id: tid, key: 'customer.memberships', value: map }, { onConflict: 'tenant_id,key' });

    await db.from('activity_logs').insert({
      tenant_id: tid,
      employee_id: actorEmployeeId,
      action: existing ? 'customer:membership:renew' : 'customer:membership:enroll',
      details: {
        customerId,
        planId: plan.id,
        planName: plan.name,
        feeMinor: plan.feeMinor,
        paymentMethod,
        startsAt: updated.startsAt,
        expiresAt: updated.expiresAt,
        invoiceId: invoiceId ?? null,
        locationId: params.locationId ?? null,
      },
    });

    this.cache.invalidate(`customer:memberships:${tid}`);
    this.cache.invalidate(`customers:${tid}`);
    return updated;
  }

  async recordDiscountUsage(tid: string, customerId: string): Promise<void> {
    const map = { ...(await this.getMembershipsMap(tid)) };
    const current = map[customerId];
    if (!current) return;
    map[customerId] = {
      ...current,
      purchasesWithDiscountCount: (current.purchasesWithDiscountCount ?? 0) + 1,
    };
    await this.supabaseService.admin
      .from('settings')
      .upsert({ tenant_id: tid, key: 'customer.memberships', value: map }, { onConflict: 'tenant_id,key' });
    this.cache.invalidate(`customer:memberships:${tid}`);
    this.cache.invalidate(`customers:${tid}`);
  }
}

@ApiTags('Customers & Loyalty')
@ApiBearerAuth()
@Controller('customers')
export class CustomersController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly membershipService: CustomerMembershipService,
    private readonly cache: AppCacheService,
  ) {}

  @Get('membership-plans')
  @RequirePermissions('customers.loyalty:view', 'pos.billing:view', 'promotions.offers:view')
  @ApiOperation({ summary: 'List chargeable 1-year customer membership plans' })
  async listMembershipPlans(@CurrentUser() user: AuthenticatedContext) {
    return this.membershipService.listPlans(resolveTenantId(user));
  }

  @Post('membership-plans')
  @RequirePermissions('promotions.offers:create', 'customers.loyalty:edit', 'company.profile:edit')
  @ApiOperation({ summary: 'Create or update a chargeable 1-year customer membership plan' })
  async saveMembershipPlan(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(MembershipPlanSchema)) body: z.infer<typeof MembershipPlanSchema>,
  ) {
    return this.membershipService.upsertPlan(resolveTenantId(user), body);
  }

  @Get()
  @RequirePermissions('customers.loyalty:view', 'pos.billing:view')
  @ApiOperation({ summary: 'List customers in tenant with 1-year membership status' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return this.cache.getOrLoad(`customers:${tid}`, 20_000, async () => {
      const [custRes, memberships] = await Promise.all([
        this.supabaseService.admin.from('customers').select('*').eq('tenant_id', tid),
        this.membershipService.getMembershipsMap(tid),
      ]);
      const customers = unwrapSupabase(custRes, 'List customers');
      return customers.map((c) => {
        const raw = memberships[c.id as string];
        const status = resolveMembershipStatus(raw);
        return {
          ...c,
          membership: raw ? { ...raw, status: status === 'none' ? 'expired' : status } : null,
        };
      });
    });
  }

  @Post()
  @RequirePermissions('customers.loyalty:create', 'pos.billing:create')
  @ApiOperation({ summary: 'Create customer profile (prevents duplicate contact numbers)' })
  async create(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CustomerSchema)) body: z.infer<typeof CustomerSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const trimmedPhone = body.phone?.trim() || undefined;
    const incomingPhoneKey = normalizePhoneKey(trimmedPhone);

    if (trimmedPhone) {
      if (trimmedPhone.replace(/\D/g, '').length < 7) {
        throw new BadRequestException('Contact number must contain at least 7 digits');
      }
      const existingRows = unwrapSupabase(
        await db.from('customers').select('id, name, details').eq('tenant_id', tid),
        'Check duplicate customer contact number',
      );
      const duplicate = existingRows.find((row) => {
        const existingPhone = (row.details as { phone?: string | null } | null)?.phone;
        const existingKey = normalizePhoneKey(existingPhone);
        return Boolean(existingKey && existingKey === incomingPhoneKey);
      });
      if (duplicate) {
        throw new ConflictException(
          `Contact number ${trimmedPhone} is already registered to customer "${String(duplicate.name ?? '')}"`,
        );
      }
    }

    const created = unwrapSupabase(
      await db
        .from('customers')
        .insert({
          tenant_id: tid,
          name: body.name.trim(),
          details: { phone: trimmedPhone, email: body.email?.trim() || undefined, gstin: body.gstin, group: body.group },
        })
        .select()
        .single(),
      'Create customer',
    );
    this.cache.invalidate(`customers:${tid}`);
    return { ...created, membership: null };
  }

  @Post(':id/membership/enroll')
  @RequirePermissions('customers.loyalty:edit', 'pos.billing:create')
  @ApiOperation({ summary: 'Charge membership fee and activate 1-year customer membership (discount unlocks on next purchase)' })
  async enrollMembership(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(MembershipChargeSchema)) body: z.infer<typeof MembershipChargeSchema>,
  ) {
    const tid = resolveTenantId(user);
    const membership = await this.membershipService.chargeAndActivate({
      tid,
      customerId: id,
      planId: body.planId,
      paymentMethod: body.paymentMethod,
      paidFeeMinor: body.amountMinor,
      actorEmployeeId: user.employeeId,
      locationId: body.locationId,
      expectedMode: 'enroll',
    });
    return {
      membership,
      receiptNo: `MEM-${Date.now().toString(36).toUpperCase()}`,
      chargedMinor: membership.lastChargedFeeMinor,
      discountEligibleFrom: 'next_purchase',
    };
  }

  @Post(':id/membership/renew')
  @RequirePermissions('customers.loyalty:edit', 'pos.billing:create')
  @ApiOperation({ summary: 'Charge renewal fee and extend customer membership validity by +1 year' })
  async renewMembership(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(MembershipChargeSchema)) body: z.infer<typeof MembershipChargeSchema>,
  ) {
    const tid = resolveTenantId(user);
    const membership = await this.membershipService.chargeAndActivate({
      tid,
      customerId: id,
      planId: body.planId,
      paymentMethod: body.paymentMethod,
      paidFeeMinor: body.amountMinor,
      actorEmployeeId: user.employeeId,
      locationId: body.locationId,
      expectedMode: 'renew',
    });
    return {
      membership,
      receiptNo: `REN-${Date.now().toString(36).toUpperCase()}`,
      chargedMinor: membership.lastChargedFeeMinor,
      discountEligibleFrom: 'next_purchase',
    };
  }

  @Get(':id/ledger')
  @RequirePermissions('customers.loyalty:view')
  @ApiOperation({ summary: 'Get customer loyalty points, store credit balances, and membership status' })
  async ledger(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const [loyalty, credit, membership] = await Promise.all([
      db.from('loyalty_transactions').select('points_delta, created_at').eq('tenant_id', tid).eq('customer_id', id),
      db.from('store_credit_ledger').select('delta_minor, created_at').eq('tenant_id', tid).eq('customer_id', id),
      this.membershipService.getCustomerMembership(tid, id),
    ]);
    const loyaltyRows = unwrapSupabase(loyalty, 'Loyalty ledger');
    const creditRows = unwrapSupabase(credit, 'Store credit ledger');
    return {
      loyaltyPointsBalance: loyaltyRows.reduce((s, r) => s + Number(r.points_delta), 0),
      storeCreditMinor: creditRows.reduce((s, r) => s + Number(r.delta_minor), 0),
      membership,
      loyaltyTransactions: loyaltyRows,
      storeCreditTransactions: creditRows,
    };
  }

  @Post(':id/loyalty')
  @RequirePermissions('customers.loyalty:edit')
  @ApiOperation({ summary: 'Record loyalty points earn or redemption' })
  async addLoyalty(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(LoyaltySchema)) body: z.infer<typeof LoyaltySchema>,
  ) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('loyalty_transactions')
        .insert({ tenant_id: tid, customer_id: id, points_delta: body.pointsDelta })
        .select()
        .single(),
      'Record loyalty transaction',
    );
  }
}

@Module({
  controllers: [CustomersController],
  providers: [CustomerMembershipService],
  exports: [CustomerMembershipService],
})
export class CustomersModule {}
