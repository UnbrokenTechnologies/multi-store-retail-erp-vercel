'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Award,
  Boxes,
  CreditCard,
  IndianRupee,
  Printer,
  Receipt,
  RefreshCw,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatInrFromMinor, getFinancialYearBounds } from '@multi-store-retail-erp/utils';
import {
  apiFetch,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DataTable,
  ErrorState,
  Input,
  KpiCard,
  LoadingSkeleton,
  ReportExportActions,
  Select,
  useErp,
} from '@multi-store-retail-erp/ui';
import {
  ACTIVITY_LOG_COLS,
  AUDIT_SESSION_COLS,
  AUDIT_VARIANCE_COLS,
  INVOICE_COLS,
  MEMBERSHIP_REPORT_COLS,
  MOVEMENT_COLS,
  PAYMENT_SUMMARY_COLS,
  PAYROLL_RUN_COLS,
  PRODUCT_SALES_COLS,
  PURCHASE_COLS,
  RETURNS_COLS,
  STOCK_COLS,
  STORE_COMPARISON_COLS,
  SUPPLIER_COLS,
  TRANSFER_COLS,
} from './company-report-columns';
import type { CompanyAllReportsResponse, CompanyReportTab } from './company-reports.types';
import { printReportRows } from './report-export';

const REPORT_META: Record<CompanyReportTab, string> = {
  overview: 'Summary & Stores',
  sales: 'Sales & Products',
  invoices: 'Sales Invoices',
  gst: 'GST Tax Summary',
  returns: 'Sales Returns',
  payments: 'Payments',
  memberships: 'Memberships',
  purchases: 'Purchases & Suppliers',
  inventory: 'Stock & Valuation',
  transfers: 'Transfers & Movements',
  audits: 'Stock Audits',
  payroll: 'HR & Payroll',
  activity: 'Activity Logs',
};

const VALID_REPORT_TABS = new Set<CompanyReportTab>(Object.keys(REPORT_META) as CompanyReportTab[]);

function resolveReportTab(activeReportKey?: string): CompanyReportTab {
  if (!activeReportKey || activeReportKey === 'reports') return 'overview';
  const stripped = activeReportKey.replace(/^reports:/, '') as CompanyReportTab;
  return VALID_REPORT_TABS.has(stripped) ? stripped : 'overview';
}

export function CompanyReportsView({
  activeReportKey,
}: {
  activeReportKey?: string;
} = {}) {
  const { user, selection, pushToast } = useErp();
  const activeFy = getFinancialYearBounds(new Date(), 4);

  const tab = resolveReportTab(activeReportKey);
  const activeReportLabel = REPORT_META[tab];

  const [fyFilter, setFyFilter] = useState(String(activeFy.fyStartYear));
  const [storeFilter, setStoreFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const storesQuery = useQuery({
    queryKey: ['company-report-stores', user?.companyId],
    enabled: Boolean(user?.companyId),
    queryFn: () =>
      apiFetch<Array<{ id: string; code: string; location_id: string; locations?: { name?: string } | null }>>('/stores'),
  });

  const effectiveLocationId = storeFilter !== 'all' ? storeFilter : '';

  const reportQuery = useQuery({
    queryKey: ['company-all-reports', user?.companyId, effectiveLocationId, fyFilter, fromDate, toDate],
    enabled: Boolean(user?.companyId),
    queryFn: () => {
      const qs = new URLSearchParams();
      qs.set('fyStartYear', fyFilter);
      if (effectiveLocationId) qs.set('locationId', effectiveLocationId);
      if (fromDate) qs.set('fromDate', fromDate);
      if (toDate) qs.set('toDate', toDate);
      return apiFetch<CompanyAllReportsResponse>(`/reports/company-all?${qs.toString()}`);
    },
  });

  const activeExportData = useMemo<{ title: string; filename: string; rows: object[] }>(() => {
    const d = reportQuery.data;
    if (!d) return { title: 'Company Reports', filename: 'company-report', rows: [] };
    switch (tab) {
      case 'overview':
        return { title: 'Store Performance Comparison Report', filename: 'company-store-comparison', rows: d.storeComparison };
      case 'sales':
        return { title: 'Top-Selling Products Report', filename: 'company-product-sales', rows: d.productSales };
      case 'invoices':
        return { title: 'Consolidated Sales Invoices Report', filename: 'company-sales-invoices', rows: d.salesInvoices };
      case 'gst':
        return { title: 'GST Tax Summary Report', filename: 'company-gst-summary', rows: d.salesInvoices };
      case 'returns':
        return { title: 'Sales Returns & Refunds Report', filename: 'company-sales-returns', rows: d.returnsReport };
      case 'payments':
        return { title: 'Payment Collection Reconciliation', filename: 'company-payments-reconciliation', rows: d.paymentTransactions };
      case 'memberships':
        return { title: 'Customer Memberships & Renewals Report', filename: 'company-memberships', rows: d.membershipsReport };
      case 'purchases':
        return { title: 'Consolidated Purchase Orders Report', filename: 'company-purchases', rows: d.purchasesReport };
      case 'inventory':
        return { title: 'Store-Wise Stock Valuation Report', filename: 'company-stock-valuation', rows: d.stockReport };
      case 'transfers':
        return { title: 'Store-to-Store Stock Transfers Report', filename: 'company-stock-transfers', rows: d.stockTransfers };
      case 'audits':
        return { title: 'Stock Audit Variance Report', filename: 'company-audit-variance', rows: d.auditVariances };
      case 'payroll':
        return { title: 'Monthly Payroll Runs Report', filename: 'company-payroll-runs', rows: d.payrollRuns };
      case 'activity':
        return { title: 'Employee & Administrative Activity Logs', filename: 'company-activity-logs', rows: d.activityLogs };
    }
  }, [reportQuery.data, tab]);

  if (reportQuery.isLoading) return <LoadingSkeleton rows={6} />;
  if (reportQuery.isError) {
    return (
      <ErrorState
        message={reportQuery.error instanceof Error ? reportQuery.error.message : 'Unable to load company reports'}
        onRetry={() => void reportQuery.refetch()}
      />
    );
  }

  const data = reportQuery.data;
  if (!data) return null;

  const s = data.summary;
  const stores = storesQuery.data ?? [];
  const storeChartData = data.storeComparison.map((st) => ({
    name: st.storeCode || st.storeName,
    salesInr: Math.round(st.salesMinor / 100),
    purchasesInr: Math.round(st.purchaseMinor / 100),
    stockValueInr: Math.round(st.stockValuationMinor / 100),
  }));
  const dailyChartData = data.dailySales.map((d) => ({
    day: d.day,
    salesInr: Math.round(d.totalMinor / 100),
    taxInr: Math.round(d.taxMinor / 100),
  }));

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[#0F172A] dark:text-white">
            {activeReportLabel}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Selected from Reports sidebar · Exportable in CSV, Excel, and PDF formats
          </p>
        </div>
      </div>

      {/* Unified Filter & Export Bar */}
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-xs">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <span className="block text-[11px] font-medium text-slate-500 mb-1">Financial Year (Apr–Mar)</span>
            <Select
              aria-label="Company report financial year"
              className="w-44 h-8 text-xs"
              value={fyFilter}
              onChange={(e) => setFyFilter(e.target.value)}
            >
              <option value={String(activeFy.fyStartYear)}>{activeFy.label} (Apr–Mar)</option>
              <option value={String(activeFy.fyStartYear - 1)}>
                {getFinancialYearBounds(activeFy.fyStartYear - 1, 4).label} (Apr–Mar)
              </option>
              <option value="all">All Financial Years</option>
            </Select>
          </div>
          <div>
            <span className="block text-[11px] font-medium text-slate-500 mb-1">Store / Location</span>
            <Select
              aria-label="Company report store filter"
              className="w-48 h-8 text-xs"
              value={storeFilter}
              onChange={(e) => setStoreFilter(e.target.value)}
            >
              <option value="all">All Stores (Consolidated)</option>
              {stores.map((st) => (
                <option key={st.id} value={st.location_id}>
                  {st.code} — {st.locations?.name ?? st.code}
                </option>
              ))}
              {selection.locationId && !stores.some((st) => st.location_id === selection.locationId) && (
                <option value={selection.locationId}>Current Location</option>
              )}
            </Select>
          </div>
          <div>
            <span className="block text-[11px] font-medium text-slate-500 mb-1">From Date</span>
            <Input
              aria-label="Report from date"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-8 w-36 text-xs"
            />
          </div>
          <div>
            <span className="block text-[11px] font-medium text-slate-500 mb-1">To Date</span>
            <Input
              aria-label="Report to date"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-8 w-36 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="primary">{data.period.fyLabel}</Badge>
          <Button size="sm" variant="outline" onClick={() => void reportQuery.refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
          <ReportExportActions
            title={activeExportData.title}
            filename={activeExportData.filename}
            rows={activeExportData.rows}
          />
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (activeExportData.rows.length === 0) {
                pushToast({ title: 'Nothing to print', description: 'No rows in the current report.', variant: 'warning' });
                return;
              }
              printReportRows(activeExportData.title, activeExportData.rows);
              pushToast({ title: 'Print preview opened', description: activeExportData.title, variant: 'info' });
            }}
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </Button>
        </div>
      </div>

      {/* Consolidated Executive KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        <KpiCard
          label={`Consolidated Sales (${s.invoiceCount} inv)`}
          value={formatInrFromMinor(s.totalSalesMinor)}
          icon={<IndianRupee className="h-4 w-4" />}
        />
        <KpiCard
          label="Total GST Output"
          value={formatInrFromMinor(s.totalTaxMinor)}
          icon={<Receipt className="h-4 w-4" />}
        />
        <KpiCard
          label={`Purchases (${s.poCount} PO / ${s.grnCount} GRN)`}
          value={formatInrFromMinor(s.totalPurchasesMinor)}
          icon={<ShoppingBag className="h-4 w-4" />}
        />
        <KpiCard
          label={`Inventory Value (${s.lowStockCount} low)`}
          value={formatInrFromMinor(s.inventoryValuationMinor)}
          icon={<Boxes className="h-4 w-4" />}
        />
        <KpiCard
          label={`Collections (Cash ${formatInrFromMinor(s.cashCollectionMinor)})`}
          value={formatInrFromMinor(s.totalCollectionMinor)}
          icon={<CreditCard className="h-4 w-4" />}
        />
        <KpiCard
          label={`Members (${s.activeMembershipsCount}) · Payroll`}
          value={formatInrFromMinor(s.payrollNetMinor)}
          icon={<Award className="h-4 w-4" />}
        />
      </div>

      {/* Executive KPI Row */}

      {tab === 'overview' && (
        <div className="space-y-4">
          {storeChartData.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Store Performance Comparison: Sales, Purchases &amp; Stock Valuation (INR)</CardTitle>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={storeChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="name" fontSize={12} />
                    <YAxis fontSize={12} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="salesInr" name="Sales (INR)" fill="#2563EB" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="purchasesInr" name="Purchases (INR)" fill="#16A34A" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="stockValueInr" name="Stock Value (INR)" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle>Store-Wise Consolidated Report</CardTitle>
                <Badge variant="neutral">{data.storeComparison.length} stores</Badge>
              </div>
              <ReportExportActions
                title="Store-Wise Consolidated Report"
                filename="company-store-comparison"
                rows={data.storeComparison}
              />
            </CardHeader>
            <CardContent>
              <DataTable data={data.storeComparison} columns={STORE_COMPARISON_COLS} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Payment Method Breakdown</CardTitle>
              <ReportExportActions
                title="Payment Method Breakdown"
                filename="company-payment-methods"
                rows={data.paymentsSummary}
              />
            </CardHeader>
            <CardContent>
              <DataTable data={data.paymentsSummary} columns={PAYMENT_SUMMARY_COLS} />
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'sales' && (
        <div className="space-y-4">
          {dailyChartData.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Consolidated Daily Sales &amp; GST Trend (INR)</CardTitle>
                <ReportExportActions
                  title="Consolidated Daily Sales Trend"
                  filename="company-daily-sales"
                  rows={data.dailySales}
                />
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailyChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="day" fontSize={12} />
                    <YAxis fontSize={12} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="salesInr" name="Revenue (INR)" fill="#2563EB" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="taxInr" name="GST Tax (INR)" fill="#0F172A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle>Top-Selling Products Report</CardTitle>
                <Badge variant="neutral">{data.productSales.length} SKUs</Badge>
              </div>
              <ReportExportActions
                title="Top-Selling Products Report"
                filename="company-product-sales"
                rows={data.productSales}
              />
            </CardHeader>
            <CardContent>
              <DataTable data={data.productSales} columns={PRODUCT_SALES_COLS} />
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'invoices' && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <CardTitle>Consolidated Sales Invoices Report</CardTitle>
              <Badge variant="neutral">{data.salesInvoices.length} invoices</Badge>
            </div>
            <ReportExportActions
              title="Consolidated Sales Invoices Report"
              filename="company-sales-invoices"
              rows={data.salesInvoices}
            />
          </CardHeader>
          <CardContent>
            <DataTable data={data.salesInvoices} columns={INVOICE_COLS} />
          </CardContent>
        </Card>
      )}

      {tab === 'gst' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <KpiCard label="Total Taxable Value" value={formatInrFromMinor(Math.max(0, s.totalSalesMinor - s.totalTaxMinor))} icon={<IndianRupee className="h-4 w-4" />} />
            <KpiCard label="GST Collected" value={formatInrFromMinor(s.totalTaxMinor)} icon={<Receipt className="h-4 w-4" />} />
            <KpiCard label={`Sales Returns (${s.returnsCount})`} value={formatInrFromMinor(s.returnsMinor)} icon={<Activity className="h-4 w-4" />} />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>GST Tax Invoice Register</CardTitle>
              <ReportExportActions
                title="GST Tax Invoice Register"
                filename="company-gst-register"
                rows={data.salesInvoices}
              />
            </CardHeader>
            <CardContent>
              <DataTable data={data.salesInvoices} columns={INVOICE_COLS} />
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'returns' && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <CardTitle>Sales Returns &amp; Refunds Report</CardTitle>
              <Badge variant="neutral">{data.returnsReport.length} returns</Badge>
            </div>
            <ReportExportActions
              title="Sales Returns & Refunds Report"
              filename="company-sales-returns"
              rows={data.returnsReport}
            />
          </CardHeader>
          <CardContent>
            <DataTable data={data.returnsReport} columns={RETURNS_COLS} />
          </CardContent>
        </Card>
      )}

      {tab === 'payments' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <KpiCard label="Total Collections" value={formatInrFromMinor(s.totalCollectionMinor)} icon={<CreditCard className="h-4 w-4" />} />
            <KpiCard label="Cash Collection" value={formatInrFromMinor(s.cashCollectionMinor)} icon={<IndianRupee className="h-4 w-4" />} />
            <KpiCard label="UPI / Card / Digital" value={formatInrFromMinor(s.digitalCollectionMinor)} icon={<CreditCard className="h-4 w-4" />} />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Payment Reconciliation by Method</CardTitle>
              <ReportExportActions
                title="Payment Reconciliation by Method"
                filename="company-payment-reconciliation"
                rows={data.paymentsSummary}
              />
            </CardHeader>
            <CardContent>
              <DataTable data={data.paymentsSummary} columns={PAYMENT_SUMMARY_COLS} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle>Payment Transactions Ledger</CardTitle>
                <Badge variant="neutral">{data.paymentTransactions.length} txns</Badge>
              </div>
              <ReportExportActions
                title="Payment Transactions Ledger"
                filename="company-payment-transactions"
                rows={data.paymentTransactions}
              />
            </CardHeader>
            <CardContent>
              <DataTable
                data={data.paymentTransactions}
                columns={[
                  { accessorKey: 'id', header: 'Txn ID', cell: ({ row }) => row.original.id.slice(0, 8) },
                  { accessorKey: 'method', header: 'Method' },
                  { accessorKey: 'provider', header: 'Provider' },
                  { accessorKey: 'locationName', header: 'Store' },
                  {
                    accessorKey: 'amountMinor',
                    header: 'Amount',
                    cell: ({ row }) => formatInrFromMinor(row.original.amountMinor),
                  },
                  {
                    accessorKey: 'createdAt',
                    header: 'Timestamp',
                    cell: ({ row }) => new Date(row.original.createdAt).toLocaleString(),
                  },
                ]}
              />
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'memberships' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <KpiCard label={`Active 1-Yr Members (${s.activeMembershipsCount})`} value={formatInrFromMinor(s.membershipFeesMinor)} icon={<Award className="h-4 w-4" />} />
            <KpiCard label="Total Memberships Recorded" value={data.membershipsReport.length} icon={<Users className="h-4 w-4" />} />
          </div>
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle>Customer 1-Year Membership Fees &amp; Renewals Report</CardTitle>
                <Badge variant="neutral">{data.membershipsReport.length} members</Badge>
              </div>
              <ReportExportActions
                title="Customer Memberships & Renewals Report"
                filename="company-memberships"
                rows={data.membershipsReport}
              />
            </CardHeader>
            <CardContent>
              <DataTable data={data.membershipsReport} columns={MEMBERSHIP_REPORT_COLS} />
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'purchases' && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle>Supplier-Wise Purchase Summary</CardTitle>
                <Badge variant="neutral">{data.supplierSummary.length} suppliers</Badge>
              </div>
              <ReportExportActions
                title="Supplier-Wise Purchase Summary"
                filename="company-supplier-summary"
                rows={data.supplierSummary}
              />
            </CardHeader>
            <CardContent>
              <DataTable data={data.supplierSummary} columns={SUPPLIER_COLS} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle>Purchase Orders &amp; Goods Receipts (GRN)</CardTitle>
                <Badge variant="neutral">{data.purchasesReport.length} POs</Badge>
              </div>
              <ReportExportActions
                title="Purchase Orders & Goods Receipts Report"
                filename="company-purchases"
                rows={data.purchasesReport}
              />
            </CardHeader>
            <CardContent>
              <DataTable data={data.purchasesReport} columns={PURCHASE_COLS} />
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <KpiCard label="Total Units in Stock" value={s.stockUnits} icon={<Boxes className="h-4 w-4" />} />
            <KpiCard label="Inventory Retail Value" value={formatInrFromMinor(s.inventoryValuationMinor)} icon={<IndianRupee className="h-4 w-4" />} />
            <KpiCard label="Low / Zero Stock SKUs" value={s.lowStockCount} icon={<Boxes className="h-4 w-4" />} />
          </div>
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle>Current Stock &amp; Valuation (`report_stock`)</CardTitle>
                <Badge variant="neutral">{data.stockReport.length} lines</Badge>
              </div>
              <ReportExportActions
                title="Current Stock & Valuation Report"
                filename="company-stock-valuation"
                rows={data.stockReport}
              />
            </CardHeader>
            <CardContent>
              <DataTable data={data.stockReport} columns={STOCK_COLS} />
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'transfers' && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle>Store-to-Store Stock Transfers</CardTitle>
                <Badge variant="neutral">{data.stockTransfers.length} transfers</Badge>
              </div>
              <ReportExportActions
                title="Store-to-Store Stock Transfers Report"
                filename="company-stock-transfers"
                rows={data.stockTransfers}
              />
            </CardHeader>
            <CardContent>
              <DataTable data={data.stockTransfers} columns={TRANSFER_COLS} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle>Auditable Stock Movement History</CardTitle>
                <Badge variant="neutral">{data.stockMovements.length} movements</Badge>
              </div>
              <ReportExportActions
                title="Stock Movement History Report"
                filename="company-stock-movements"
                rows={data.stockMovements}
              />
            </CardHeader>
            <CardContent>
              <DataTable data={data.stockMovements} columns={MOVEMENT_COLS} />
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'audits' && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle>Stock Audit Sessions</CardTitle>
                <Badge variant="neutral">{data.auditSessions.length} sessions</Badge>
              </div>
              <ReportExportActions
                title="Stock Audit Sessions Report"
                filename="company-audit-sessions"
                rows={data.auditSessions}
              />
            </CardHeader>
            <CardContent>
              <DataTable data={data.auditSessions} columns={AUDIT_SESSION_COLS} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle>Stock Audit Variance Report (`report_audit`)</CardTitle>
                <Badge variant="neutral">{data.auditVariances.length} lines</Badge>
              </div>
              <ReportExportActions
                title="Stock Audit Variance Report"
                filename="company-audit-variance"
                rows={data.auditVariances}
              />
            </CardHeader>
            <CardContent>
              <DataTable data={data.auditVariances} columns={AUDIT_VARIANCE_COLS} />
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'payroll' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <KpiCard label="Active Employees" value={s.activeEmployees} icon={<Users className="h-4 w-4" />} />
            <KpiCard label={`Payroll Runs (${s.payrollRunsCount})`} value={formatInrFromMinor(s.payrollNetMinor)} icon={<IndianRupee className="h-4 w-4" />} />
            <KpiCard label="Pending Leave Requests" value={s.pendingLeavesCount} icon={<Activity className="h-4 w-4" />} />
            <KpiCard label="Pending Advance Requests" value={s.pendingAdvancesCount} icon={<Activity className="h-4 w-4" />} />
          </div>
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle>Monthly Payroll Runs Summary</CardTitle>
                <Badge variant="neutral">{data.payrollRuns.length} runs</Badge>
              </div>
              <ReportExportActions
                title="Monthly Payroll Runs Summary"
                filename="company-payroll-runs"
                rows={data.payrollRuns}
              />
            </CardHeader>
            <CardContent>
              <DataTable data={data.payrollRuns} columns={PAYROLL_RUN_COLS} />
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'activity' && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <CardTitle>Employee &amp; Administrative Activity Audit Logs</CardTitle>
              <Badge variant="neutral">{data.activityLogs.length} events</Badge>
            </div>
            <ReportExportActions
              title="Employee & Administrative Activity Logs"
              filename="company-activity-logs"
              rows={data.activityLogs}
            />
          </CardHeader>
          <CardContent>
            <DataTable data={data.activityLogs} columns={ACTIVITY_LOG_COLS} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
