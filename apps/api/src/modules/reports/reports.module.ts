import { Body, Controller, Get, Module, NotFoundException, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import {
  getFinancialYearBounds,
  getFinancialYearQuarter,
  isDateInFinancialYear,
} from '@multi-store-retail-erp/utils';
import { z } from 'zod';
import { AppCacheService } from '../../common/app-cache.service';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveCompanyId, resolveLocationAccess, resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { JobsModule } from '../jobs/jobs.module';
import { JobsService } from '../jobs/jobs.service';

const EnqueueReportJobSchema = z.object({
  reportType: z.enum(['sales', 'stock', 'audit', 'gst', 'company_all']),
  format: z.enum(['json', 'csv', 'tsv', 'html_pdf']).default('csv'),
  locationId: z.string().uuid().optional(),
  filters: z.record(z.unknown()).default({}),
});

@ApiTags('Reports & Analytics')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly cache: AppCacheService,
    private readonly jobsService: JobsService,
  ) {}

  @Get('company-dashboard')
  @RequirePermissions('reports.company:view', 'company.profile:view')
  @ApiOperation({ summary: 'Real database-driven Company Admin dashboard KPIs and store comparison' })
  async companyDashboard(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return this.cache.getOrLoad(`reports:dashboard:${tid}`, 20_000, async () => {
      const db = this.supabaseService.admin;
      const now = new Date();
      const todayPrefix = now.toISOString().slice(0, 10);
      const monthPrefix = now.toISOString().slice(0, 7);
      const fy = getFinancialYearBounds(now, 4);
      const quarter = getFinancialYearQuarter(now, 4);

      const [
        storesRes,
        employeesRes,
        registersRes,
        invoicesRes,
        purchasesRes,
        balancesRes,
        transfersRes,
        auditsRes,
        paymentsRes,
      ] = await Promise.all([
        db.from('stores').select('id, code, location_id, locations(name)').eq('tenant_id', tid),
        db.from('employees').select('id, active').eq('tenant_id', tid),
        db.from('registers').select('id, location_id').eq('tenant_id', tid),
        db.from('sales_invoices').select('id, location_id, total_minor, status, created_at').eq('tenant_id', tid),
        db.from('purchase_orders').select('id, status, created_at, purchase_orders_items(quantity, unit_cost_minor)').eq('tenant_id', tid),
        db.from('stock_balances').select('location_id, variant_id, quantity, product_variants(selling_price)').eq('tenant_id', tid),
        db.from('stock_transfers').select('id, status').eq('tenant_id', tid),
        db.from('audit_sessions').select('id, status').eq('tenant_id', tid),
        db.from('sales_payments').select('method, amount_minor, status').eq('tenant_id', tid),
      ]);

      const stores = storesRes.data ?? [];
      const employees = employeesRes.data ?? [];
      const registers = registersRes.data ?? [];
      const invoices = (invoicesRes.data ?? []).filter((i) => i.status === 'paid');
      const purchases = purchasesRes.data ?? [];
      const balances = balancesRes.data ?? [];
      const transfers = transfersRes.data ?? [];
      const audits = auditsRes.data ?? [];
      const payments = (paymentsRes.data ?? []).filter((p) => p.status === 'paid');

      const todaySalesMinor = invoices
        .filter((i) => String(i.created_at).startsWith(todayPrefix))
        .reduce((s, i) => s + Number(i.total_minor), 0);
      const monthlySalesMinor = invoices
        .filter((i) => String(i.created_at).startsWith(monthPrefix))
        .reduce((s, i) => s + Number(i.total_minor), 0);
      const fySalesMinor = invoices
        .filter((i) => i.created_at && isDateInFinancialYear(String(i.created_at), fy.fyStartYear, 4))
        .reduce((s, i) => s + Number(i.total_minor), 0);

      const calcPoTotal = (po: { purchase_orders_items?: unknown }) => {
        const items = (po.purchase_orders_items ?? []) as Array<{ quantity: number; unit_cost_minor: number }>;
        return items.reduce((s, it) => s + Math.round(Number(it.quantity) * Number(it.unit_cost_minor)), 0);
      };
      const totalPurchasesMinor = purchases.reduce((sum, po) => sum + calcPoTotal(po), 0);
      const fyPurchasesMinor = purchases
        .filter((po) => po.created_at && isDateInFinancialYear(String(po.created_at), fy.fyStartYear, 4))
        .reduce((sum, po) => sum + calcPoTotal(po), 0);

      const inventoryValuationMinor = balances.reduce((sum, b) => {
        const pv = b.product_variants as unknown as { selling_price?: number } | null;
        const priceMinor = Math.round(Number(pv?.selling_price ?? 0) * 100);
        return sum + Math.round(Number(b.quantity) * priceMinor);
      }, 0);

      const lowStockProducts = balances.filter((b) => Number(b.quantity) <= 5).length;
      const pendingStockTransfers = transfers.filter((t) =>
        ['draft', 'pending_approval', 'approved', 'reserved'].includes(String(t.status)),
      ).length;
      const inTransitTransfers = transfers.filter((t) =>
        ['dispatched', 'in_transit', 'partially_received'].includes(String(t.status)),
      ).length;
      const pendingStockAudits = audits.filter((a) =>
        ['draft', 'in_progress', 'submitted', 'recount_requested'].includes(String(a.status)),
      ).length;

      const cashCollectionMinor = payments
        .filter((p) => p.method === 'cash')
        .reduce((s, p) => s + Number(p.amount_minor), 0);
      const totalCollectionMinor = payments.reduce((s, p) => s + Number(p.amount_minor), 0);

      const storePerformance = stores.map((st) => {
        const loc = st.locations as unknown as { name?: string } | null;
        const storeInvoices = invoices.filter((i) => i.location_id === st.location_id);
        const salesMinor = storeInvoices.reduce((s, i) => s + Number(i.total_minor), 0);
        return {
          storeId: st.id,
          storeCode: st.code,
          storeName: loc?.name ?? st.code,
          invoiceCount: storeInvoices.length,
          salesMinor,
        };
      });

      return {
        financialYear: {
          fyStartYear: fy.fyStartYear,
          fyEndYear: fy.fyEndYear,
          label: fy.label,
          shortLabel: fy.shortLabel,
          startDate: fy.startDate,
          endDate: fy.endDate,
          quarter: quarter.label,
        },
        totalStores: stores.length,
        totalEmployees: employees.filter((e) => e.active).length,
        activeBillingCounters: registers.length,
        todaySalesMinor,
        monthlySalesMinor,
        fySalesMinor,
        totalPurchasesMinor,
        fyPurchasesMinor,
        inventoryValuationMinor,
        lowStockProducts,
        pendingStockTransfers,
        inTransitTransfers,
        pendingStockAudits,
        cashCollectionMinor,
        totalCollectionMinor,
        storePerformance,
      };
    });
  }

  @Get('sales')
  @RequirePermissions('reports.pos:view', 'reports.company:view')
  @ApiOperation({ summary: 'Authorized daily sales report from central database view report_sales (supports Apr–Mar FY filtering)' })
  async salesReport(
    @CurrentUser() user: AuthenticatedContext,
    @Query('locationId') locationId?: string,
    @Query('fyStartYear') fyStartYear?: string,
  ) {
    const tid = resolveTenantId(user);
    let q = this.supabaseService.admin.from('report_sales').select('*').eq('tenant_id', tid);
    if (locationId) {
      resolveLocationAccess(user, locationId);
      q = q.eq('location_id', locationId);
    }
    const rows = unwrapSupabase(await q, 'Report sales');
    if (fyStartYear && /^\d{4}$/.test(fyStartYear)) {
      const targetFy = Number(fyStartYear);
      return rows.filter((r) => r.day && isDateInFinancialYear(String(r.day), targetFy, 4));
    }
    return rows;
  }

  @Get('stock')
  @RequirePermissions('reports.inventory:view', 'reports.company:view')
  @ApiOperation({ summary: 'Authorized stock report from central database view report_stock' })
  async stockReport(@CurrentUser() user: AuthenticatedContext, @Query('locationId') locationId?: string) {
    const tid = resolveTenantId(user);
    let q = this.supabaseService.admin.from('report_stock').select('*').eq('tenant_id', tid);
    if (locationId) {
      resolveLocationAccess(user, locationId);
      q = q.eq('location_id', locationId);
    }
    return unwrapSupabase(await q, 'Report stock');
  }

  @Get('audit')
  @RequirePermissions('reports.audit:view', 'reports.company:view')
  @ApiOperation({ summary: 'Authorized stock audit variance report from view report_audit' })
  async auditReport(@CurrentUser() user: AuthenticatedContext, @Query('locationId') locationId?: string) {
    const tid = resolveTenantId(user);
    let q = this.supabaseService.admin.from('report_audit').select('*').eq('tenant_id', tid);
    if (locationId) {
      resolveLocationAccess(user, locationId);
      q = q.eq('location_id', locationId);
    }
    return unwrapSupabase(await q, 'Report audit');
  }

  @Get('gst')
  @RequirePermissions('reports.pos:view', 'reports.company:view')
  @ApiOperation({ summary: 'GST sales tax summary report (supports Apr–Mar FY filtering)' })
  async gstReport(
    @CurrentUser() user: AuthenticatedContext,
    @Query('locationId') locationId?: string,
    @Query('fyStartYear') fyStartYear?: string,
  ) {
    const tid = resolveTenantId(user);
    let q = this.supabaseService.admin
      .from('sales_invoices')
      .select('id, invoice_no, location_id, total_minor, created_at, sales_invoice_items(quantity, unit_price_minor, discount_minor, tax_minor)')
      .eq('tenant_id', tid)
      .eq('status', 'paid')
      .order('created_at', { ascending: false })
      .limit(200);
    if (locationId) {
      resolveLocationAccess(user, locationId);
      q = q.eq('location_id', locationId);
    }
    if (fyStartYear && /^\d{4}$/.test(fyStartYear)) {
      const bounds = getFinancialYearBounds(Number(fyStartYear), 4);
      q = q.gte('created_at', bounds.startIso).lte('created_at', bounds.endIso);
    }
    return unwrapSupabase(await q, 'GST report');
  }

  @Get('company-all')
  @RequirePermissions('reports.company:view')
  @ApiOperation({
    summary:
      'Consolidated Company Admin enterprise reports suite covering sales, GST, payments, purchases, inventory, transfers, audits, memberships, HR/payroll, and activity logs',
  })
  async companyAllReports(
    @CurrentUser() user: AuthenticatedContext,
    @Query('locationId') locationId?: string,
    @Query('fyStartYear') fyStartYear?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ) {
    const tid = resolveTenantId(user);
    if (locationId) {
      resolveLocationAccess(user, locationId);
    }

    const activeFy =
      fyStartYear === 'all'
        ? null
        : /^\d{4}$/.test(fyStartYear ?? '')
          ? getFinancialYearBounds(Number(fyStartYear), 4)
          : getFinancialYearBounds(new Date(), 4);

    const cacheKey = `reports:all:${tid}:${locationId ?? 'all'}:${activeFy?.fyStartYear ?? 'all'}:${fromDate ?? ''}:${toDate ?? ''}`;

    return this.cache.getOrLoad(cacheKey, 15_000, async () => {
      const db = this.supabaseService.admin;
      const inRange = (iso?: string | null) => {
        if (!iso) return false;
        const day = String(iso).slice(0, 10);
        if (activeFy && !isDateInFinancialYear(String(iso), activeFy.fyStartYear, 4)) return false;
        if (fromDate && day < fromDate) return false;
        if (toDate && day > toDate) return false;
        return true;
      };

      const [
        locationsRes,
        storesRes,
        employeesRes,
        variantsRes,
        invoicesRes,
        paymentsRes,
        purchasesRes,
        suppliersRes,
        stockRes,
        movementsRes,
        transfersRes,
        returnsRes,
        auditsRes,
        auditSessionsRes,
        customersRes,
        settingsRes,
        activityLogsRes,
        employeeLogsRes,
      ] = await Promise.all([
        db.from('locations').select('id, name, kind').eq('tenant_id', tid),
        db.from('stores').select('id, code, location_id').eq('tenant_id', tid),
        db.from('employees').select('id, employee_code, name, active').eq('tenant_id', tid),
        db
          .from('product_variants')
          .select('id, sku, selling_price, products(name, hsn)')
          .eq('tenant_id', tid),
        db
          .from('sales_invoices')
          .select(
            'id, invoice_no, location_id, customer_id, total_minor, status, created_at, sales_invoice_items(id, variant_id, quantity, unit_price_minor, discount_minor, tax_minor)',
          )
          .eq('tenant_id', tid)
          .order('created_at', { ascending: false })
          .limit(500),
        db
          .from('sales_payments')
          .select('id, invoice_id, method, provider, amount_minor, status, created_at')
          .eq('tenant_id', tid)
          .order('created_at', { ascending: false })
          .limit(500),
        db
          .from('purchase_orders')
          .select('id, document_no, supplier_id, location_id, status, created_at, purchase_orders_items(quantity, unit_cost_minor), goods_receipts(id)')
          .eq('tenant_id', tid)
          .order('created_at', { ascending: false })
          .limit(500),
        db.from('suppliers').select('id, name').eq('tenant_id', tid),
        db.from('report_stock').select('*').eq('tenant_id', tid),
        db
          .from('stock_movements')
          .select('id, location_id, variant_id, quantity_delta, reason, created_at')
          .eq('tenant_id', tid)
          .order('created_at', { ascending: false })
          .limit(300),
        db
          .from('stock_transfers')
          .select('id, document_no, source_id, destination_id, status, created_at, stock_transfers_items(quantity, unit_cost_minor)')
          .eq('tenant_id', tid)
          .order('created_at', { ascending: false })
          .limit(300),
        db
          .from('sales_returns')
          .select('id, invoice_id, location_id, reason, refund_mode, total_minor, created_at')
          .eq('tenant_id', tid)
          .order('created_at', { ascending: false })
          .limit(300),
        db.from('report_audit').select('*').eq('tenant_id', tid),
        db
          .from('audit_sessions')
          .select('id, location_id, status, blind, created_at')
          .eq('tenant_id', tid)
          .order('created_at', { ascending: false })
          .limit(200),
        db.from('customers').select('id, name, details').eq('tenant_id', tid),
        db
          .from('settings')
          .select('key, value')
          .eq('tenant_id', tid)
          .in('key', ['customer.memberships', 'hr.payroll_runs', 'hr.leave_requests', 'hr.advances']),
        db
          .from('activity_logs')
          .select('id, action, employee_id, created_at')
          .eq('tenant_id', tid)
          .order('created_at', { ascending: false })
          .limit(200),
        db
          .from('employee_logs')
          .select('id, action, employee_id, created_at')
          .eq('tenant_id', tid)
          .order('created_at', { ascending: false })
          .limit(200),
      ]);

      const locations = locationsRes.data ?? [];
      const stores = storesRes.data ?? [];
      const employees = employeesRes.data ?? [];
      const variants = variantsRes.data ?? [];
      const suppliers = suppliersRes.data ?? [];
      const customers = customersRes.data ?? [];
      const settingsMap = new Map((settingsRes.data ?? []).map((s) => [s.key as string, s.value]));

      const locNameById = new Map(locations.map((l) => [l.id as string, l.name as string]));
      const supplierNameById = new Map(suppliers.map((s) => [s.id as string, s.name as string]));
      const customerNameById = new Map(customers.map((c) => [c.id as string, c.name as string]));
      const empNameById = new Map(employees.map((e) => [e.id as string, `${e.name} (${e.employee_code})`]));
      const variantById = new Map(
        variants.map((v) => {
          const prod = v.products as unknown as { name?: string; hsn?: string | null } | null;
          return [
            v.id as string,
            {
              sku: String(v.sku ?? ''),
              name: String(prod?.name ?? v.sku ?? 'Product'),
              hsn: prod?.hsn ?? null,
              sellingPriceMinor: Math.round(Number(v.selling_price ?? 0) * 100),
            },
          ];
        }),
      );

      // Filtered sales invoices (paid only for revenue/GST, all non-draft respected cleanly)
      const allInvoices = (invoicesRes.data ?? []).filter(
        (inv) =>
          inv.status === 'paid' &&
          (!locationId || inv.location_id === locationId) &&
          inRange(inv.created_at as string),
      );
      const filteredInvoiceIds = new Set(allInvoices.map((i) => i.id as string));

      // Daily sales rollup
      const dailyMap = new Map<string, { day: string; invoices: number; totalMinor: number; taxMinor: number }>();
      const productSalesMap = new Map<
        string,
        { variantId: string; sku: string; productName: string; hsn: string; unitsSold: number; grossSalesMinor: number; discountMinor: number; taxMinor: number }
      >();
      let totalTaxMinor = 0;
      let totalDiscountMinor = 0;

      const salesInvoices = allInvoices.map((inv) => {
        const items = (inv.sales_invoice_items ?? []) as Array<{
          variant_id: string;
          quantity: number;
          unit_price_minor: number;
          discount_minor: number;
          tax_minor: number;
        }>;
        const invTaxMinor = items.reduce((s, it) => s + Number(it.tax_minor ?? 0), 0);
        const invDiscountMinor = items.reduce((s, it) => s + Number(it.discount_minor ?? 0), 0);
        totalTaxMinor += invTaxMinor;
        totalDiscountMinor += invDiscountMinor;

        const day = String(inv.created_at).slice(0, 10);
        const dEntry = dailyMap.get(day) ?? { day, invoices: 0, totalMinor: 0, taxMinor: 0 };
        dEntry.invoices += 1;
        dEntry.totalMinor += Number(inv.total_minor ?? 0);
        dEntry.taxMinor += invTaxMinor;
        dailyMap.set(day, dEntry);

        for (const it of items) {
          const info = variantById.get(it.variant_id);
          const pEntry = productSalesMap.get(it.variant_id) ?? {
            variantId: it.variant_id,
            sku: info?.sku ?? it.variant_id.slice(0, 8),
            productName: info?.name ?? 'Unknown SKU',
            hsn: info?.hsn ?? '—',
            unitsSold: 0,
            grossSalesMinor: 0,
            discountMinor: 0,
            taxMinor: 0,
          };
          pEntry.unitsSold += Number(it.quantity ?? 0);
          pEntry.grossSalesMinor += Math.round(Number(it.quantity ?? 0) * Number(it.unit_price_minor ?? 0));
          pEntry.discountMinor += Number(it.discount_minor ?? 0);
          pEntry.taxMinor += Number(it.tax_minor ?? 0);
          productSalesMap.set(it.variant_id, pEntry);
        }

        const totalMinor = Number(inv.total_minor ?? 0);
        return {
          id: inv.id as string,
          invoiceNo: String(inv.invoice_no ?? ''),
          locationId: String(inv.location_id ?? ''),
          locationName: locNameById.get(String(inv.location_id ?? '')) ?? 'Store',
          customerName: inv.customer_id ? (customerNameById.get(String(inv.customer_id)) ?? 'Customer') : 'Walk-in',
          taxableMinor: Math.max(0, totalMinor - invTaxMinor),
          discountMinor: invDiscountMinor,
          taxMinor: invTaxMinor,
          totalMinor,
          itemCount: items.length,
          createdAt: String(inv.created_at ?? ''),
        };
      });

      const dailySales = Array.from(dailyMap.values()).sort((a, b) => a.day.localeCompare(b.day));
      const productSales = Array.from(productSalesMap.values()).sort((a, b) => b.grossSalesMinor - a.grossSalesMinor);

      // Payments
      const invoiceLocationById = new Map(allInvoices.map((i) => [i.id as string, String(i.location_id ?? '')]));
      const filteredPayments = (paymentsRes.data ?? []).filter((p) => {
        if (p.status !== 'paid') return false;
        if (!inRange(p.created_at as string)) return false;
        if (locationId && !filteredInvoiceIds.has(String(p.invoice_id ?? ''))) return false;
        return true;
      });
      const paymentMethodMap = new Map<string, { method: string; count: number; amountMinor: number }>();
      for (const p of filteredPayments) {
        const m = String(p.method ?? 'other');
        const cur = paymentMethodMap.get(m) ?? { method: m, count: 0, amountMinor: 0 };
        cur.count += 1;
        cur.amountMinor += Number(p.amount_minor ?? 0);
        paymentMethodMap.set(m, cur);
      }
      const paymentsSummary = Array.from(paymentMethodMap.values()).sort((a, b) => b.amountMinor - a.amountMinor);
      const paymentTransactions = filteredPayments.map((p) => {
        const locId = invoiceLocationById.get(String(p.invoice_id ?? '')) ?? '';
        return {
          id: String(p.id),
          method: String(p.method),
          provider: p.provider ? String(p.provider) : 'DIRECT',
          amountMinor: Number(p.amount_minor ?? 0),
          locationName: locId ? (locNameById.get(locId) ?? 'Store') : 'Company',
          createdAt: String(p.created_at),
        };
      });

      // Purchases & Suppliers
      const filteredPos = (purchasesRes.data ?? []).filter(
        (po) => (!locationId || po.location_id === locationId) && inRange(po.created_at as string),
      );
      const supplierMap = new Map<string, { supplierId: string; supplierName: string; poCount: number; totalMinor: number }>();
      let totalGrnsCount = 0;
      const purchasesReport = filteredPos.map((po) => {
        const items = (po.purchase_orders_items ?? []) as Array<{ quantity: number; unit_cost_minor: number }>;
        const poTotalMinor = items.reduce(
          (s, it) => s + Math.round(Number(it.quantity ?? 0) * Number(it.unit_cost_minor ?? 0)),
          0,
        );
        const grns = (po.goods_receipts ?? []) as Array<{ id: string }>;
        totalGrnsCount += grns.length;
        const supId = String(po.supplier_id ?? '');
        const supName = supplierNameById.get(supId) ?? 'Supplier';
        const sEntry = supplierMap.get(supId) ?? { supplierId: supId, supplierName: supName, poCount: 0, totalMinor: 0 };
        sEntry.poCount += 1;
        sEntry.totalMinor += poTotalMinor;
        supplierMap.set(supId, sEntry);

        return {
          id: String(po.id),
          documentNo: String(po.document_no ?? ''),
          supplierName: supName,
          locationName: locNameById.get(String(po.location_id ?? '')) ?? 'Location',
          status: String(po.status ?? ''),
          grnCount: grns.length,
          totalMinor: poTotalMinor,
          createdAt: String(po.created_at ?? ''),
        };
      });
      const supplierSummary = Array.from(supplierMap.values()).sort((a, b) => b.totalMinor - a.totalMinor);

      // Stock & Movements & Transfers
      const stockRowsRaw = (stockRes.data ?? []).filter((r) => !locationId || r.location_id === locationId);
      const stockReport = stockRowsRaw.map((r) => {
        const info = variantById.get(String(r.variant_id));
        const qty = Number(r.quantity ?? 0);
        const unitPriceMinor = info?.sellingPriceMinor ?? 0;
        return {
          variantId: String(r.variant_id),
          sku: info?.sku ?? String(r.variant_id).slice(0, 8),
          productName: info?.name ?? 'Product',
          locationId: String(r.location_id),
          locationName: locNameById.get(String(r.location_id)) ?? 'Location',
          quantity: qty,
          unitPriceMinor,
          valuationMinor: Math.round(qty * unitPriceMinor),
        };
      });

      const stockMovements = (movementsRes.data ?? [])
        .filter((m) => (!locationId || m.location_id === locationId) && inRange(m.created_at as string))
        .map((m) => {
          const info = variantById.get(String(m.variant_id));
          return {
            id: String(m.id),
            sku: info?.sku ?? String(m.variant_id).slice(0, 8),
            productName: info?.name ?? 'Product',
            locationName: locNameById.get(String(m.location_id)) ?? 'Location',
            quantityDelta: Number(m.quantity_delta ?? 0),
            reason: String(m.reason ?? ''),
            createdAt: String(m.created_at ?? ''),
          };
        });

      const stockTransfers = (transfersRes.data ?? [])
        .filter(
          (t) =>
            (!locationId || t.source_id === locationId || t.destination_id === locationId) &&
            inRange(t.created_at as string),
        )
        .map((t) => {
          const items = (t.stock_transfers_items ?? []) as Array<{ quantity: number }>;
          return {
            id: String(t.id),
            documentNo: String(t.document_no ?? ''),
            fromLocation: locNameById.get(String(t.source_id)) ?? 'Source',
            toLocation: locNameById.get(String(t.destination_id)) ?? 'Destination',
            status: String(t.status ?? ''),
            totalUnits: items.reduce((s, it) => s + Number(it.quantity ?? 0), 0),
            createdAt: String(t.created_at ?? ''),
          };
        });

      // Returns
      const returnsReport = (returnsRes.data ?? [])
        .filter((r) => (!locationId || r.location_id === locationId) && inRange(r.created_at as string))
        .map((r) => ({
          id: String(r.id),
          locationName: locNameById.get(String(r.location_id)) ?? 'Store',
          refundMode: String(r.refund_mode ?? ''),
          reason: String(r.reason ?? ''),
          totalMinor: Number(r.total_minor ?? 0),
          createdAt: String(r.created_at ?? ''),
        }));

      // Audits
      const rawAuditRows = (auditsRes.data ?? []).filter((a) => !locationId || a.location_id === locationId);
      const auditVariances = rawAuditRows.map((a) => {
        const info = variantById.get(String(a.variant_id));
        return {
          locationName: locNameById.get(String(a.location_id)) ?? 'Location',
          sku: info?.sku ?? String(a.variant_id).slice(0, 8),
          productName: info?.name ?? 'Product',
          expected: Number(a.expected ?? 0),
          counted: Number(a.counted ?? 0),
          variance: Number(a.variance ?? 0),
        };
      });
      const auditSessions = (auditSessionsRes.data ?? [])
        .filter((s) => (!locationId || s.location_id === locationId) && inRange(s.created_at as string))
        .map((s) => ({
          id: String(s.id),
          locationName: locNameById.get(String(s.location_id)) ?? 'Location',
          status: String(s.status ?? ''),
          blind: Boolean(s.blind),
          createdAt: String(s.created_at ?? ''),
        }));

      // Memberships
      const membershipsRaw = (settingsMap.get('customer.memberships') ?? {}) as Record<
        string,
        {
          customerId: string;
          planName: string;
          discountPercent: number;
          status: string;
          startsAt: string;
          expiresAt: string;
          lastChargedFeeMinor: number;
          renewalCount: number;
          purchasesWithDiscountCount: number;
        }
      >;
      const membershipsReport = Object.values(membershipsRaw).map((m) => ({
        customerId: m.customerId,
        customerName: customerNameById.get(m.customerId) ?? m.customerId.slice(0, 8),
        planName: m.planName,
        status: new Date(m.expiresAt).getTime() >= Date.now() && m.status !== 'cancelled' ? 'active' : m.status === 'cancelled' ? 'cancelled' : 'expired',
        discountPercent: m.discountPercent,
        feeMinor: Number(m.lastChargedFeeMinor ?? 0),
        startsAt: m.startsAt,
        expiresAt: m.expiresAt,
        renewalCount: m.renewalCount ?? 0,
        purchasesWithDiscountCount: m.purchasesWithDiscountCount ?? 0,
      }));

      // HR & Payroll
      const payrollRuns = (((settingsMap.get('hr.payroll_runs') as { items?: Array<{ id: string; year: number; month: number; financialYear?: string; status: string; employeeCount: number; totalGrossMinor: number; totalNetMinor: number; createdAt: string }> })?.items) ?? []).filter((r) =>
        inRange(r.createdAt),
      );
      const leaveRequests = ((settingsMap.get('hr.leave_requests') as { items?: Array<{ status: string }> })?.items) ?? [];
      const advances = ((settingsMap.get('hr.advances') as { items?: Array<{ status: string; amountMinor: number }> })?.items) ?? [];

      // Activity Logs
      const activityLogs = [
        ...(employeeLogsRes.data ?? []).map((l) => ({
          id: String(l.id),
          source: 'Employee',
          action: String(l.action),
          actor: empNameById.get(String(l.employee_id)) ?? String(l.employee_id).slice(0, 8),
          createdAt: String(l.created_at),
        })),
        ...(activityLogsRes.data ?? []).map((l) => ({
          id: String(l.id),
          source: 'Activity',
          action: String(l.action),
          actor: empNameById.get(String(l.employee_id)) ?? String(l.employee_id).slice(0, 8),
          createdAt: String(l.created_at),
        })),
      ]
        .filter((l) => inRange(l.createdAt))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      // Store comparison across visible stores
      const visibleStores = locationId ? stores.filter((s) => s.location_id === locationId) : stores;
      const storeComparison = visibleStores.map((st) => {
        const stInvoices = salesInvoices.filter((i) => i.locationId === st.location_id);
        const stStock = stockReport.filter((s) => s.locationId === st.location_id);
        const stPos = filteredPos.filter((po) => po.location_id === st.location_id);
        const stReturns = (returnsRes.data ?? []).filter(
          (r) => r.location_id === st.location_id && inRange(r.created_at as string),
        );
        const salesMinor = stInvoices.reduce((s, i) => s + i.totalMinor, 0);
        const taxMinor = stInvoices.reduce((s, i) => s + i.taxMinor, 0);
        const purchaseMinor = stPos.reduce((s, po) => {
          const items = (po.purchase_orders_items ?? []) as Array<{ quantity: number; unit_cost_minor: number }>;
          return s + items.reduce((x, it) => x + Math.round(Number(it.quantity ?? 0) * Number(it.unit_cost_minor ?? 0)), 0);
        }, 0);
        return {
          storeId: String(st.id),
          locationId: String(st.location_id),
          storeCode: String(st.code),
          storeName: locNameById.get(String(st.location_id)) ?? String(st.code),
          invoiceCount: stInvoices.length,
          salesMinor,
          taxMinor,
          returnsMinor: stReturns.reduce((s, r) => s + Number(r.total_minor ?? 0), 0),
          stockUnits: stStock.reduce((s, x) => s + x.quantity, 0),
          stockValuationMinor: stStock.reduce((s, x) => s + x.valuationMinor, 0),
          poCount: stPos.length,
          purchaseMinor,
        };
      });

      const totalSalesMinor = salesInvoices.reduce((s, i) => s + i.totalMinor, 0);
      const totalPurchasesMinor = purchasesReport.reduce((s, p) => s + p.totalMinor, 0);
      const totalReturnsMinor = returnsReport.reduce((s, r) => s + r.totalMinor, 0);
      const inventoryValuationMinor = stockReport.reduce((s, x) => s + x.valuationMinor, 0);
      const cashCollectionMinor = paymentsSummary.find((p) => p.method === 'cash')?.amountMinor ?? 0;
      const totalCollectionMinor = paymentsSummary.reduce((s, p) => s + p.amountMinor, 0);

      return {
        period: {
          fyLabel: activeFy ? `${activeFy.label} (Apr–Mar)` : 'All Financial Years',
          fyStartYear: activeFy?.fyStartYear ?? null,
          fromDate: fromDate ?? null,
          toDate: toDate ?? null,
          locationId: locationId ?? null,
        },
        summary: {
          totalStores: visibleStores.length,
          activeEmployees: employees.filter((e) => e.active).length,
          totalSalesMinor,
          invoiceCount: salesInvoices.length,
          avgBillMinor: salesInvoices.length > 0 ? Math.round(totalSalesMinor / salesInvoices.length) : 0,
          totalTaxMinor,
          totalDiscountMinor,
          totalPurchasesMinor,
          poCount: purchasesReport.length,
          grnCount: totalGrnsCount,
          inventoryValuationMinor,
          stockUnits: stockReport.reduce((s, x) => s + x.quantity, 0),
          lowStockCount: stockReport.filter((x) => x.quantity <= 5).length,
          totalCollectionMinor,
          cashCollectionMinor,
          digitalCollectionMinor: Math.max(0, totalCollectionMinor - cashCollectionMinor),
          returnsCount: returnsReport.length,
          returnsMinor: totalReturnsMinor,
          pendingTransfersCount: stockTransfers.filter((t) => ['draft', 'pending_approval', 'approved', 'reserved'].includes(t.status)).length,
          inTransitTransfersCount: stockTransfers.filter((t) => ['dispatched', 'in_transit', 'partially_received'].includes(t.status)).length,
          auditSessionsCount: auditSessions.length,
          activeMembershipsCount: membershipsReport.filter((m) => m.status === 'active').length,
          membershipFeesMinor: membershipsReport.reduce((s, m) => s + m.feeMinor, 0),
          payrollRunsCount: payrollRuns.length,
          payrollNetMinor: payrollRuns.reduce((s, r) => s + Number(r.totalNetMinor ?? 0), 0),
          pendingLeavesCount: leaveRequests.filter((l) => l.status === 'pending').length,
          pendingAdvancesCount: advances.filter((a) => a.status === 'pending').length,
          activityEventsCount: activityLogs.length,
        },
        storeComparison,
        dailySales,
        salesInvoices,
        productSales,
        paymentsSummary,
        paymentTransactions,
        purchasesReport,
        supplierSummary,
        stockReport,
        stockMovements,
        stockTransfers,
        returnsReport,
        membershipsReport,
        auditVariances,
        auditSessions,
        payrollRuns,
        activityLogs,
      };
    });
  }

  @Post('jobs')
  @RequirePermissions('reports.company:view', 'reports.pos:view', 'reports.inventory:view', 'reports.audit:view')
  @ApiOperation({ summary: 'Enqueue a durable async report export job (CSV, Excel TSV, Printable HTML/PDF)' })
  async enqueueReportJob(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(EnqueueReportJobSchema)) body: z.infer<typeof EnqueueReportJobSchema>,
  ) {
    const tid = resolveTenantId(user);
    const cid = resolveCompanyId(user);
    if (body.locationId) resolveLocationAccess(user, body.locationId);
    const reportJob = await this.jobsService.enqueueReportJob({
      tenantId: tid,
      companyId: cid,
      locationId: body.locationId ?? null,
      requestedByEmployeeId: user.employeeId,
      reportType: body.reportType,
      format: body.format,
      filters: body.filters,
    });
    // Process immediately when small enough; durable job remains safely resumable if interrupted
    await this.jobsService.processDueJobs(tid, `report-${user.employeeId.slice(0, 6)}`, 2);
    return this.jobsService.getReportJob(tid, reportJob.id);
  }

  @Get('jobs')
  @RequirePermissions('reports.company:view', 'reports.pos:view', 'reports.inventory:view', 'reports.audit:view')
  @ApiOperation({ summary: 'List async report export jobs' })
  async listReportJobs(@CurrentUser() user: AuthenticatedContext) {
    return this.jobsService.listReportJobs(resolveTenantId(user));
  }

  @Get('jobs/:id')
  @RequirePermissions('reports.company:view', 'reports.pos:view', 'reports.inventory:view', 'reports.audit:view')
  @ApiOperation({ summary: 'Get async report job status & metadata' })
  async getReportJob(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    const job = await this.jobsService.getReportJob(resolveTenantId(user), id);
    const meta = { ...job };
    delete meta.content;
    return meta;
  }

  @Get('jobs/:id/download')
  @RequirePermissions('reports.company:view', 'reports.pos:view', 'reports.inventory:view', 'reports.audit:view')
  @ApiOperation({ summary: 'Download completed async report export within payload safety bounds' })
  async downloadReportJob(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const job = await this.jobsService.getReportJob(resolveTenantId(user), id);
    if (job.status !== 'completed' || !job.content) {
      throw new NotFoundException(`Report job ${id} is not ready (status: ${job.status})`);
    }
    const ext = job.format === 'tsv' ? 'xls' : job.format === 'html_pdf' ? 'html' : job.format;
    const mime =
      job.format === 'csv'
        ? 'text/csv; charset=utf-8'
        : job.format === 'tsv'
          ? 'application/vnd.ms-excel; charset=utf-8'
          : job.format === 'html_pdf'
            ? 'text/html; charset=utf-8'
            : 'application/json; charset=utf-8';
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `attachment; filename="${job.reportType}-${job.id.slice(0, 8)}.${ext}"`);
    res.send(job.content);
  }
}

@Module({ imports: [JobsModule], controllers: [ReportsController] })
export class ReportsModule {}
