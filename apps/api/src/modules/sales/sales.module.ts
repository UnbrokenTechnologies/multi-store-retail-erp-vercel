import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Module,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { calculateInvoiceTotals } from '@multi-store-retail-erp/billing-engine';
import { validateHybridPayments } from '@multi-store-retail-erp/payment-engine';
import { evaluateMembershipDiscount } from '@multi-store-retail-erp/promotion-engine';
import { isCompanyWideRole } from '@multi-store-retail-erp/rbac';
import { formatFinancialYearInvoiceNo } from '@multi-store-retail-erp/tax-engine';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { CreatePosInvoiceSchema } from '@multi-store-retail-erp/validation';
import { multiplyQuantityMinor } from '@multi-store-retail-erp/utils';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { MaintenanceService } from '../../common/maintenance.service';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import {
  resolveLocationAccess,
  resolveRegisterAccess,
  resolveTenantId,
  unwrapSupabase,
} from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { CustomersModule, CustomerMembershipService } from '../customers/customers.module';
import { InventoryModule, InventoryService } from '../inventory/inventory.module';

@ApiTags('Sales & Invoices')
@ApiBearerAuth()
@Controller('pos/invoices')
export class SalesController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly inventoryService: InventoryService,
    private readonly membershipService: CustomerMembershipService,
    private readonly maintenanceService: MaintenanceService,
  ) {}

  private async enrichInvoices(tid: string, invoices: Array<Record<string, unknown>>) {
    if (invoices.length === 0) return [];
    const db = this.supabaseService.admin;

    const customerIds = Array.from(
      new Set(invoices.map((i) => i.customer_id as string | null).filter((x): x is string => Boolean(x))),
    );
    const variantIds = Array.from(
      new Set(
        invoices.flatMap((i) => {
          const items = (i.sales_invoice_items as Array<Record<string, unknown>> | undefined) ?? [];
          return items.map((it) => it.variant_id as string | null).filter((x): x is string => Boolean(x));
        }),
      ),
    );

    const [compRes, settingsRes, storesRes, custRes, varRes] = await Promise.all([
      db.from('companies').select('id, name, gstin').eq('tenant_id', tid).limit(1).maybeSingle(),
      db.from('settings').select('key, value').eq('tenant_id', tid).in('key', ['company.profile', 'store.metadata']),
      db.from('stores').select('id, code, location_id, locations(name, kind)').eq('tenant_id', tid),
      customerIds.length > 0
        ? db.from('customers').select('id, name, details').eq('tenant_id', tid).in('id', customerIds)
        : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
      variantIds.length > 0
        ? db
            .from('product_variants')
            .select('id, sku, attributes, products(id, name, hsn, brands(name))')
            .eq('tenant_id', tid)
            .in('id', variantIds)
        : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    ]);

    const settingsMap = new Map<string, Record<string, unknown>>();
    for (const s of (settingsRes.data ?? []) as Array<{ key: string; value: Record<string, unknown> }>) {
      settingsMap.set(s.key, s.value ?? {});
    }

    const profile = settingsMap.get('company.profile') ?? {};
    const invoiceSettings = (profile.invoiceSettings ?? {}) as { showLogoOnInvoice?: boolean };
    const companyAddressParts = [
      profile.address as string | undefined,
      profile.city as string | undefined,
      profile.stateName as string | undefined,
      profile.pincode as string | undefined,
      profile.country as string | undefined,
    ].filter((v): v is string => Boolean(v && v.trim()));

    const companyInfo = {
      name: (compRes.data?.name as string | undefined) ?? 'Retail Enterprise',
      legalName: (profile.legalName as string | null) ?? null,
      gstin: (compRes.data?.gstin as string | null) ?? null,
      pan: (profile.pan as string | null) ?? null,
      cin: (profile.cin as string | null) ?? null,
      logoUrl: invoiceSettings.showLogoOnInvoice === false ? null : ((profile.logoUrl as string | null) ?? null),
      address: companyAddressParts.length > 0 ? companyAddressParts.join(', ') : null,
      phone: (profile.phone as string | null) ?? null,
      email: (profile.email as string | null) ?? null,
      website: (profile.website as string | null) ?? null,
      footerNote: (profile.invoiceFooterNote as string | null) ?? null,
      termsAndConditions: (profile.termsAndConditions as string | null) ?? null,
    };

    const storeMetaMap = settingsMap.get('store.metadata') as Record<string, Record<string, unknown>> | undefined;
    const storeByLocation = new Map<string, Record<string, unknown>>();
    for (const st of (storesRes.data ?? []) as Array<Record<string, unknown>>) {
      const meta = (storeMetaMap?.[st.id as string] ?? {}) as Record<string, unknown>;
      const locObj = st.locations as { name?: string } | null;
      storeByLocation.set(st.location_id as string, {
        storeId: st.id,
        storeName: locObj?.name ?? (st.code as string) ?? 'Store',
        storeCode: (st.code as string | null) ?? null,
        storeAddress: (meta.address as string | null) ?? null,
        storePhone: (meta.phone as string | null) ?? null,
        storeGstin: (meta.gstin as string | null) ?? null,
      });
    }

    const custMap = new Map<string, { id: string; name: string; phone: string | null; gstin: string | null }>();
    for (const c of (custRes.data ?? []) as Array<{ id: string; name: string; details?: Record<string, unknown> }>) {
      const det = c.details ?? {};
      custMap.set(c.id, {
        id: c.id,
        name: c.name,
        phone: (det.phone as string | null) ?? null,
        gstin: (det.gstin as string | null) ?? null,
      });
    }

    const variantMap = new Map<
      string,
      { productName: string; sku: string; hsn: string | null; brandName: string | null; size: string | null }
    >();
    for (const v of (varRes.data ?? []) as Array<Record<string, unknown>>) {
      const attrs = (v.attributes ?? {}) as Record<string, unknown>;
      const prod = v.products as { name?: string; hsn?: string | null; brands?: { name?: string } | null } | null;
      variantMap.set(v.id as string, {
        productName: prod?.name ?? (v.sku as string),
        sku: v.sku as string,
        hsn: prod?.hsn ?? null,
        brandName: prod?.brands?.name ?? (attrs.brandName as string | null) ?? null,
        size: (attrs.size as string | null) ?? null,
      });
    }

    return invoices.map((inv) => {
      const items = (inv.sales_invoice_items as Array<Record<string, unknown>> | undefined) ?? [];
      const enrichedItems = items.map((it) => {
        const meta = variantMap.get(it.variant_id as string);
        return {
          ...it,
          productName: meta?.productName ?? `Item ${(it.variant_id as string).slice(0, 8)}`,
          sku: meta?.sku ?? null,
          hsn: meta?.hsn ?? null,
          brandName: meta?.brandName ?? null,
          size: meta?.size ?? null,
        };
      });
      const locId = inv.location_id as string;
      const storeInfo = storeByLocation.get(locId) ?? {
        storeId: null,
        storeName: `Store ${locId.slice(0, 8)}`,
        storeCode: null,
        storeAddress: companyInfo.address,
        storePhone: companyInfo.phone,
        storeGstin: companyInfo.gstin,
      };
      const customerInfo = inv.customer_id ? (custMap.get(inv.customer_id as string) ?? null) : null;
      return {
        ...inv,
        sales_invoice_items: enrichedItems,
        storeInfo,
        companyInfo,
        customerInfo,
      };
    });
  }

  @Get()
  @RequirePermissions('pos.billing:view', 'reports.pos:view')
  @ApiOperation({ summary: 'List sales invoices scoped by authorized store/location' })
  async list(@CurrentUser() user: AuthenticatedContext, @Query('locationId') locationId?: string) {
    const tid = resolveTenantId(user);
    let q = this.supabaseService.admin
      .from('sales_invoices')
      .select('*, sales_invoice_items(*), sales_payments(*)')
      .eq('tenant_id', tid)
      .order('created_at', { ascending: false })
      .limit(100);
    if (locationId) {
      resolveLocationAccess(user, locationId);
      q = q.eq('location_id', locationId);
    } else if (!isCompanyWideRole(user) && user.locationIds.length > 0) {
      q = q.in('location_id', user.locationIds);
    }
    const rows = unwrapSupabase(await q, 'List sales invoices') as Array<Record<string, unknown>>;
    return this.enrichInvoices(tid, rows);
  }

  @Get(':id')
  @RequirePermissions('pos.billing:view')
  @ApiOperation({ summary: 'Get single sales invoice with line items and payments' })
  async getOne(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    const tid = resolveTenantId(user);
    const inv = unwrapSupabase(
      await this.supabaseService.admin
        .from('sales_invoices')
        .select('*, sales_invoice_items(*), sales_payments(*)')
        .eq('tenant_id', tid)
        .eq('id', id)
        .single(),
      'Get sales invoice',
    );
    resolveLocationAccess(user, inv.location_id as string);
    const [enriched] = await this.enrichInvoices(tid, [inv as Record<string, unknown>]);
    return enriched ?? inv;
  }

  @Post()
  @RequirePermissions('pos.billing:create')
  @ApiOperation({
    summary:
      'Enforce discount/price-override RBAC, validate store pricing/GST/stock, verify split payments, and post invoice idempotently',
  })
  async create(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CreatePosInvoiceSchema))
    body: z.infer<typeof CreatePosInvoiceSchema>,
  ) {
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, body.locationId);
    if (body.registerId) {
      resolveRegisterAccess(user, body.registerId);
    }
    await this.maintenanceService.assertWritable({
      tenantId: tid,
      locationId: body.locationId,
      registerId: body.registerId ?? null,
      operation: 'POS invoice posting',
    });

    // Server-side RBAC enforcement for manual discounts & price overrides
    const hasManualDiscount =
      body.cartDiscountMinor > 0 || body.items.some((i) => i.manualDiscountMinor > 0);
    if (
      hasManualDiscount &&
      !isCompanyWideRole(user) &&
      !user.permissions.includes('pos.billing:apply_discount')
    ) {
      throw new ForbiddenException('Missing permission pos.billing:apply_discount');
    }

    const hasPriceOverride = body.items.some((i) => i.overridePriceMinor !== undefined);
    if (
      hasPriceOverride &&
      !isCompanyWideRole(user) &&
      !user.permissions.includes('pos.billing:override_price')
    ) {
      throw new ForbiddenException('Missing permission pos.billing:override_price');
    }

    const db = this.supabaseService.admin;

    // Idempotency guard BEFORE deducting stock: check if first sale movement already exists
    const firstEventKey = `sale:${body.idempotencyKey}:0`;
    const { data: existingMove } = await db
      .from('stock_movements')
      .select('created_at')
      .eq('tenant_id', tid)
      .eq('event_key', firstEventKey)
      .maybeSingle();
    if (existingMove) {
      const { data: recentInvoices } = await db
        .from('sales_invoices')
        .select('*, sales_invoice_items(*), sales_payments(*)')
        .eq('tenant_id', tid)
        .eq('location_id', body.locationId)
        .order('created_at', { ascending: false })
        .limit(5);
      if (recentInvoices && recentInvoices.length > 0) {
        const dupInv = recentInvoices[0];
        return {
          duplicate: true,
          invoiceId: dupInv.id,
          invoiceNo: dupInv.invoice_no,
          grandTotalMinor: dupInv.total_minor,
          status: dupInv.status,
          invoice: dupInv,
        };
      }
    }

    const variantIds = body.items.map((i) => i.variantId);
    const [variantsRes, overrideRes, storeRes, companyRes] = await Promise.all([
      db
        .from('product_variants')
        .select('id, sku, selling_price, attributes, products(name, hsn, tax_rates(rate))')
        .eq('tenant_id', tid)
        .in('id', variantIds),
      db
        .from('settings')
        .select('value')
        .eq('tenant_id', tid)
        .eq('key', `store.overrides.${body.locationId}`)
        .maybeSingle(),
      db
        .from('stores')
        .select('code')
        .eq('tenant_id', tid)
        .eq('location_id', body.locationId)
        .maybeSingle(),
      db
        .from('settings')
        .select('value')
        .eq('tenant_id', tid)
        .eq('key', 'company.profile')
        .maybeSingle(),
    ]);

    const variants = unwrapSupabase(variantsRes, 'Fetch invoice variants');
    const overrideMap = (overrideRes.data?.value ?? {}) as Record<
      string,
      { available?: boolean; sellingPriceMinor?: number | null }
    >;
    const companyProfile = (companyRes.data?.value ?? {}) as {
      stateCode?: string;
      invoicePrefix?: string;
      financialYearStartMonth?: number;
    };

    const variantMap = new Map(variants.map((v) => [v.id as string, v]));
    const resolvedLines = body.items.map((item) => {
      const v = variantMap.get(item.variantId);
      if (!v) throw new BadRequestException(`Unknown variant ${item.variantId}`);
      const storeOverride = overrideMap[item.variantId];
      if (storeOverride && storeOverride.available === false) {
        throw new BadRequestException(`Product ${v.sku} is disabled for sale at this store`);
      }
      const prod = v.products as unknown as {
        name?: string;
        hsn?: string | null;
        tax_rates?: { rate?: number } | null;
      } | null;
      const attrs = (v.attributes ?? {}) as Record<string, unknown>;
      const storeOrCatalogPriceMinor =
        storeOverride?.sellingPriceMinor ?? Math.round(Number(v.selling_price) * 100);
      return {
        variantId: item.variantId,
        sku: v.sku as string,
        name: prod?.name ?? (v.sku as string),
        hsn: prod?.hsn ?? null,
        quantity: item.quantity,
        unitPriceMinor: item.overridePriceMinor ?? storeOrCatalogPriceMinor,
        taxRatePercent: Number(prod?.tax_rates?.rate ?? 0),
        taxInclusive: attrs.taxInclusive !== false,
        discountMinor: item.manualDiscountMinor,
      };
    });

    // Server-side 1-year chargeable membership & next-purchase discount validation
    let membershipDiscountMinor = 0;
    let membershipFeeMinor = 0;
    let membershipPlanToActivateId: string | null = null;

    if ((body.enrollMembershipPlanId || body.applyMembershipDiscount) && !body.customerId) {
      throw new BadRequestException(
        'Select a registered customer for membership enrollment, renewal, or membership discount',
      );
    }

    if (body.enrollMembershipPlanId && body.customerId) {
      const plans = await this.membershipService.listPlans(tid);
      const plan = plans.find((p) => p.id === body.enrollMembershipPlanId && p.active);
      if (!plan) {
        throw new BadRequestException('Selected membership plan is invalid or inactive');
      }
      if (body.applyMembershipDiscount) {
        throw new BadRequestException(
          'Membership discount unlocks starting from the next purchase after enrollment',
        );
      }
      membershipFeeMinor = plan.feeMinor;
      membershipPlanToActivateId = plan.id;
    } else if (body.applyMembershipDiscount && body.customerId) {
      const membership = await this.membershipService.getCustomerMembership(tid, body.customerId);
      const netBeforeCartMinor = resolvedLines.reduce((sum, l) => {
        const gross = multiplyQuantityMinor(l.quantity, l.unitPriceMinor);
        return sum + Math.max(0, gross - (l.discountMinor ?? 0));
      }, 0);
      const evalRes = evaluateMembershipDiscount({
        membership,
        cartSubtotalMinor: netBeforeCartMinor,
      });
      if (!evalRes.eligible) {
        throw new BadRequestException(evalRes.reason ?? 'Customer membership discount is not eligible');
      }
      membershipDiscountMinor = evalRes.discountMinor;
    }

    const calc = calculateInvoiceTotals({
      invoiceType: body.invoiceType,
      sellerStateCode: companyProfile.stateCode ?? '27',
      placeOfSupplyStateCode: body.placeOfSupply ?? companyProfile.stateCode ?? '27',
      cartDiscountMinor: body.cartDiscountMinor + membershipDiscountMinor,
      enableRoundOff: true,
      lines: resolvedLines,
    });

    const totalCollectibleMinor = calc.grandTotalMinor + membershipFeeMinor;
    const paymentValidation = validateHybridPayments(body.payments, totalCollectibleMinor);
    if (!paymentValidation.invoicePaid) {
      throw new BadRequestException('Invoice cannot be marked paid until full tender is confirmed');
    }

    // Deduct stock atomically for all items; compensate on failure
    const deducted: Array<{ variantId: string; quantity: number; idx: number }> = [];
    try {
      for (const [idx, item] of body.items.entries()) {
        await this.inventoryService.applyMovement({
          tenantId: tid,
          locationId: body.locationId,
          variantId: item.variantId,
          quantityDelta: -item.quantity,
          eventKey: `sale:${body.idempotencyKey}:${idx}`,
          reason: 'sale',
        });
        deducted.push({ variantId: item.variantId, quantity: item.quantity, idx });
      }
    } catch (err) {
      for (const d of deducted) {
        await this.inventoryService.applyMovement({
          tenantId: tid,
          locationId: body.locationId,
          variantId: d.variantId,
          quantityDelta: d.quantity,
          eventKey: `sale-rollback:${body.idempotencyKey}:${d.idx}`,
          reason: 'inward',
          allowNegative: true,
        });
      }
      throw err;
    }

    // Generate sequential FY invoice number per register when registerId is provided
    let invoiceNo = `INV-${Date.now().toString(36).toUpperCase()}`;
    const targetRegId = body.registerId || user.registerIds[0];
    if (targetRegId) {
      const { data: seqRow } = await db
        .from('document_sequences')
        .select('id, next_value')
        .eq('tenant_id', tid)
        .eq('register_id', targetRegId)
        .eq('document_type', 'sales_invoice')
        .maybeSingle();
      const seqNum = Number(seqRow?.next_value ?? 1);
      await db.from('document_sequences').upsert(
        {
          tenant_id: tid,
          register_id: targetRegId,
          document_type: 'sales_invoice',
          next_value: seqNum + 1,
        },
        { onConflict: 'tenant_id,register_id,document_type' },
      );
      invoiceNo = formatFinancialYearInvoiceNo({
        prefix: companyProfile.invoicePrefix ?? 'INV',
        storeCode: (storeRes.data?.code as string) ?? 'STR',
        registerCode: targetRegId.slice(0, 4).toUpperCase(),
        sequenceNumber: seqNum,
        fyStartMonth: companyProfile.financialYearStartMonth ?? 4,
      });
    }

    const invoice = unwrapSupabase(
      await db
        .from('sales_invoices')
        .insert({
          tenant_id: tid,
          location_id: body.locationId,
          total_minor: totalCollectibleMinor,
          status: 'paid',
          invoice_no: invoiceNo,
          customer_id: body.customerId ?? null,
        })
        .select()
        .single(),
      'Insert sales invoice',
    );

    await db.from('sales_invoice_items').insert(
      calc.lines.map((l) => ({
        tenant_id: tid,
        invoice_id: invoice.id,
        variant_id: l.variantId,
        quantity: l.quantity,
        unit_price_minor: l.unitPriceMinor,
        discount_minor: l.discountMinor,
        tax_minor: l.gst.totalTaxMinor,
      })),
    );

    if (body.payments.length > 0) {
      await db.from('sales_payments').insert(
        body.payments.map((p) => ({
          tenant_id: tid,
          invoice_id: invoice.id,
          method: p.method,
          provider: p.provider ?? null,
          amount_minor: p.amountMinor,
          status: 'paid',
        })),
      );
    }

    let activatedMembership = null;
    if (membershipPlanToActivateId && body.customerId) {
      activatedMembership = await this.membershipService.chargeAndActivate({
        tid,
        customerId: body.customerId,
        planId: membershipPlanToActivateId,
        paymentMethod: body.payments[0]?.method ?? 'cash',
        paidFeeMinor: membershipFeeMinor,
        invoiceId: invoice.id as string,
        actorEmployeeId: user.employeeId,
        locationId: body.locationId,
      });
    } else if (membershipDiscountMinor > 0 && body.customerId) {
      await this.membershipService.recordDiscountUsage(tid, body.customerId);
    }

    await db.from('activity_logs').insert({
      tenant_id: tid,
      employee_id: user.employeeId,
      action: 'pos:invoice:post',
      details: {
        invoiceId: invoice.id,
        invoiceNo,
        totalMinor: totalCollectibleMinor,
        membershipFeeMinor,
        membershipDiscountMinor,
        locationId: body.locationId,
      },
    });

    return {
      invoiceId: invoice.id,
      invoiceNo,
      grandTotalMinor: totalCollectibleMinor,
      membershipFeeMinor,
      membershipDiscountMinor,
      activatedMembership,
      status: invoice.status,
      invoice,
      calculation: calc,
    };
  }
}

@Module({
  imports: [InventoryModule, CustomersModule],
  controllers: [SalesController],
})
export class SalesModule {}
