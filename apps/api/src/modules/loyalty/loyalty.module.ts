import { BadRequestException, Body, Controller, Get, Module, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const AdjustLoyaltySchema = z.object({
  customerId: z.string().uuid(),
  pointsDelta: z.number().int().refine((v) => v !== 0, 'pointsDelta cannot be zero'),
});

const StoreCreditSchema = z.object({
  customerId: z.string().uuid(),
  deltaMinor: z.number().int().refine((v) => v !== 0, 'deltaMinor cannot be zero'),
});

@ApiTags('Loyalty & Store Credit')
@ApiBearerAuth()
@Controller('loyalty')
export class LoyaltyController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Get('customers/:customerId/ledger')
  @RequirePermissions('customers.loyalty:view')
  @ApiOperation({ summary: 'Get customer loyalty points and store credit balances & ledger' })
  async ledger(@CurrentUser() user: AuthenticatedContext, @Param('customerId') customerId: string) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const [ptsRes, creditRes] = await Promise.all([
      db
        .from('loyalty_transactions')
        .select('*')
        .eq('tenant_id', tid)
        .eq('customer_id', customerId)
        .order('created_at', { ascending: false }),
      db
        .from('store_credit_ledger')
        .select('*')
        .eq('tenant_id', tid)
        .eq('customer_id', customerId)
        .order('created_at', { ascending: false }),
    ]);

    const pointsRows = unwrapSupabase(ptsRes, 'Loyalty ledger');
    const creditRows = unwrapSupabase(creditRes, 'Store credit ledger');

    return {
      customerId,
      pointsBalance: pointsRows.reduce((s, r) => s + Number(r.points_delta), 0),
      storeCreditMinor: creditRows.reduce((s, r) => s + Number(r.delta_minor), 0),
      loyaltyTransactions: pointsRows,
      storeCreditTransactions: creditRows,
    };
  }

  @Post('points')
  @RequirePermissions('customers.loyalty:edit')
  @ApiOperation({ summary: 'Earn or redeem customer loyalty points with overspend protection' })
  async adjustPoints(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(AdjustLoyaltySchema)) body: z.infer<typeof AdjustLoyaltySchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;

    if (body.pointsDelta < 0) {
      const existing = unwrapSupabase(
        await db
          .from('loyalty_transactions')
          .select('points_delta')
          .eq('tenant_id', tid)
          .eq('customer_id', body.customerId),
        'Check loyalty balance',
      );
      const balance = existing.reduce((s, r) => s + Number(r.points_delta), 0);
      if (balance + body.pointsDelta < 0) {
        throw new BadRequestException(
          `Insufficient loyalty points: available ${balance}, requested ${Math.abs(body.pointsDelta)}`,
        );
      }
    }

    return unwrapSupabase(
      await db
        .from('loyalty_transactions')
        .insert({ tenant_id: tid, customer_id: body.customerId, points_delta: body.pointsDelta })
        .select()
        .single(),
      'Post loyalty transaction',
    );
  }

  @Post('store-credit')
  @RequirePermissions('customers.loyalty:edit')
  @ApiOperation({ summary: 'Credit or redeem customer store credit with overspend protection' })
  async adjustStoreCredit(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(StoreCreditSchema)) body: z.infer<typeof StoreCreditSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;

    if (body.deltaMinor < 0) {
      const existing = unwrapSupabase(
        await db
          .from('store_credit_ledger')
          .select('delta_minor')
          .eq('tenant_id', tid)
          .eq('customer_id', body.customerId),
        'Check store credit balance',
      );
      const balance = existing.reduce((s, r) => s + Number(r.delta_minor), 0);
      if (balance + body.deltaMinor < 0) {
        throw new BadRequestException(
          `Insufficient store credit: available ${balance}, requested ${Math.abs(body.deltaMinor)}`,
        );
      }
    }

    return unwrapSupabase(
      await db
        .from('store_credit_ledger')
        .insert({ tenant_id: tid, customer_id: body.customerId, delta_minor: body.deltaMinor })
        .select()
        .single(),
      'Post store credit ledger',
    );
  }
}

@Module({ controllers: [LoyaltyController] })
export class LoyaltyModule {}
