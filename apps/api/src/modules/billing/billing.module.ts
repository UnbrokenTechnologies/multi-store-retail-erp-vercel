import { Body, Controller, Get, Module, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { calculateInvoiceTotals } from '@multi-store-retail-erp/billing-engine';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { MaintenanceService } from '../../common/maintenance.service';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveLocationAccess, resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const HoldBillSchema = z.object({
  locationId: z.string().uuid(),
  payload: z.record(z.unknown()),
});

const OpenCashSessionSchema = z.object({
  registerId: z.string().uuid(),
  openingMinor: z.number().int().min(0),
});

const CashMovementSchema = z.object({
  sessionId: z.string().uuid(),
  deltaMinor: z.number().int().refine((v) => v !== 0, 'deltaMinor cannot be zero'),
  reason: z.string().min(2).max(200),
});

const CloseCashSessionSchema = z.object({
  sessionId: z.string().uuid(),
  countedMinor: z.number().int().min(0),
});

@ApiTags('POS Billing & Cash Register')
@ApiBearerAuth()
@Controller('pos')
export class BillingController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly maintenanceService: MaintenanceService,
  ) {}

  @Get('catalog')
  @RequirePermissions('pos.billing:view')
  @ApiOperation({ summary: 'Get POS product catalog with store-specific availability, pricing, barcodes, and stock' })
  async catalog(@CurrentUser() user: AuthenticatedContext, @Query('locationId') locationId: string) {
    const tid = resolveTenantId(user);
    if (locationId) resolveLocationAccess(user, locationId);
    const db = this.supabaseService.admin;

    const [variantsRes, stockRes, barcodesRes, overrideRes] = await Promise.all([
      db
        .from('product_variants')
        .select('id, product_id, sku, selling_price, attributes, products(id, name, hsn, active, brands(name), categories(name), tax_rates(rate))')
        .eq('tenant_id', tid),
      locationId
        ? db.from('stock_balances').select('variant_id, quantity').eq('tenant_id', tid).eq('location_id', locationId)
        : Promise.resolve({ data: [], error: null }),
      db.from('barcodes').select('variant_id, barcode').eq('tenant_id', tid),
      locationId
        ? db.from('settings').select('value').eq('tenant_id', tid).eq('key', `store.overrides.${locationId}`).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    const variants = unwrapSupabase(variantsRes, 'POS catalog variants');
    const stockMap = new Map((stockRes.data ?? []).map((s) => [s.variant_id as string, Number(s.quantity)]));
    const barcodeMap = new Map((barcodesRes.data ?? []).map((b) => [b.variant_id as string, b.barcode as string]));
    const overrides = (overrideRes.data?.value ?? {}) as Record<
      string,
      { available?: boolean; sellingPriceMinor?: number | null }
    >;

    return variants
      .filter((v) => {
        const prod = v.products as unknown as { active?: boolean } | null;
        if (prod?.active === false) return false;
        const ov = overrides[v.id as string];
        if (ov && ov.available === false) return false;
        return true;
      })
      .map((v) => {
        const prod = v.products as unknown as {
          id?: string;
          name?: string;
          hsn?: string | null;
          active?: boolean;
          brands?: { name?: string } | null;
          categories?: { name?: string } | null;
          tax_rates?: { rate?: number } | null;
        } | null;
        const attrs = (v.attributes ?? {}) as Record<string, unknown>;
        const ov = overrides[v.id as string];
        return {
          variantId: v.id,
          productId: v.product_id,
          productCode: (attrs.productCode as string | null) ?? null,
          sku: v.sku,
          barcode: barcodeMap.get(v.id as string) ?? null,
          name: prod?.name ?? v.sku,
          brandName: prod?.brands?.name ?? (attrs.brandName as string | null) ?? null,
          categoryName: prod?.categories?.name ?? (attrs.categoryName as string | null) ?? 'General',
          subCategory: (attrs.subCategory as string | null) ?? null,
          collection: (attrs.collection as string | null) ?? null,
          gender: (attrs.gender as string | null) ?? null,
          size: (attrs.size as string | null) ?? null,
          hsn: prod?.hsn ?? null,
          mrpMinor: Number(attrs.mrpMinor ?? Math.round(Number(v.selling_price) * 100)),
          sellingPriceMinor: ov?.sellingPriceMinor ?? Math.round(Number(v.selling_price) * 100),
          taxRatePercent: Number(prod?.tax_rates?.rate ?? attrs.gstRatePercent ?? 0),
          taxInclusive: attrs.taxInclusive !== false,
          availableStock: stockMap.get(v.id as string) ?? 0,
        };
      });
  }

  @Post('preview')
  @RequirePermissions('pos.billing:view')
  @ApiOperation({ summary: 'Preview GST & round-off invoice calculation' })
  preview(@Body() body: Parameters<typeof calculateInvoiceTotals>[0]) {
    return calculateInvoiceTotals(body);
  }

  @Get('held-bills')
  @RequirePermissions('pos.billing:view')
  @ApiOperation({ summary: 'List held bills for a store location' })
  async listHeldBills(@CurrentUser() user: AuthenticatedContext, @Query('locationId') locationId: string) {
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, locationId);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('held_bills')
        .select('*')
        .eq('tenant_id', tid)
        .eq('location_id', locationId)
        .order('created_at', { ascending: false }),
      'List held bills',
    );
  }

  @Post('held-bills')
  @RequirePermissions('pos.billing:create')
  @ApiOperation({ summary: 'Save a bill to held bills queue' })
  async holdBill(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(HoldBillSchema)) body: z.infer<typeof HoldBillSchema>,
  ) {
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, body.locationId);
    await this.maintenanceService.assertWritable({ tenantId: tid, locationId: body.locationId, operation: 'hold_bill' });
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('held_bills')
        .insert({ tenant_id: tid, location_id: body.locationId, payload: body.payload })
        .select()
        .single(),
      'Hold bill',
    );
  }

  @Get('cash-sessions')
  @RequirePermissions('pos.cash_register:view')
  @ApiOperation({ summary: 'List cash register sessions and day closings' })
  async listCashSessions(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('cash_sessions')
        .select('*, cash_movements(*), day_closings(*)')
        .eq('tenant_id', tid)
        .order('created_at', { ascending: false })
        .limit(50),
      'List cash sessions',
    );
  }

  @Post('cash-sessions/open')
  @RequirePermissions('pos.cash_register:create')
  @ApiOperation({ summary: 'Open cashier register shift with opening cash float' })
  async openShift(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(OpenCashSessionSchema)) body: z.infer<typeof OpenCashSessionSchema>,
  ) {
    const tid = resolveTenantId(user);
    await this.maintenanceService.assertWritable({ tenantId: tid, registerId: body.registerId, operation: 'open_cash_shift' });
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('cash_sessions')
        .insert({
          tenant_id: tid,
          register_id: body.registerId,
          employee_id: user.employeeId,
          opening_minor: body.openingMinor,
        })
        .select()
        .single(),
      'Open cash session',
    );
  }

  @Post('cash-sessions/movement')
  @RequirePermissions('pos.cash_register:create')
  @ApiOperation({ summary: 'Record cash deposit or withdrawal in an open shift' })
  async cashMovement(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CashMovementSchema)) body: z.infer<typeof CashMovementSchema>,
  ) {
    const tid = resolveTenantId(user);
    await this.maintenanceService.assertWritable({ tenantId: tid, operation: 'cash_movement' });
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('cash_movements')
        .insert({
          tenant_id: tid,
          session_id: body.sessionId,
          delta_minor: body.deltaMinor,
          reason: body.reason,
        })
        .select()
        .single(),
      'Record cash movement',
    );
  }

  @Post('cash-sessions/close')
  @RequirePermissions('pos.cash_register:create')
  @ApiOperation({ summary: 'Close cashier shift and record day closing variance' })
  async closeShift(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CloseCashSessionSchema)) body: z.infer<typeof CloseCashSessionSchema>,
  ) {
    const tid = resolveTenantId(user);
    await this.maintenanceService.assertWritable({ tenantId: tid, operation: 'close_cash_shift' });
    const db = this.supabaseService.admin;
    const session = unwrapSupabase(
      await db.from('cash_sessions').select('*').eq('tenant_id', tid).eq('id', body.sessionId).single(),
      'Lookup cash session',
    );
    const moves = unwrapSupabase(
      await db.from('cash_movements').select('delta_minor').eq('tenant_id', tid).eq('session_id', body.sessionId),
      'Cash movements',
    );
    const expectedMinor =
      Number(session.opening_minor) + moves.reduce((s, m) => s + Number(m.delta_minor), 0);

    await db
      .from('cash_sessions')
      .update({ closed_at: new Date().toISOString() })
      .eq('tenant_id', tid)
      .eq('id', body.sessionId);

    return unwrapSupabase(
      await db
        .from('day_closings')
        .insert({
          tenant_id: tid,
          session_id: body.sessionId,
          expected_minor: expectedMinor,
          counted_minor: body.countedMinor,
        })
        .select()
        .single(),
      'Create day closing',
    );
  }
}

@Module({ controllers: [BillingController] })
export class BillingModule {}
