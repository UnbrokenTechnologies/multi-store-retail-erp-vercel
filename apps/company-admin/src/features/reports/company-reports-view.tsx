'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Award,
  Boxes,
  ClipboardCheck,
  CreditCard,
  Download,
  FileSpreadsheet,
  IndianRupee,
  Printer,
  Receipt,
  RefreshCw,
  ShoppingBag,
  Store,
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
import { downloadReportCsv, downloadReportExcel, printReportRows } from './report-export';

const REPORT_TABS: Array<{ key: CompanyReportTab; label: string; icon: React.ReactNode }> = [
  { key: 'overview', label: 'All Summary & Stores', icon: <Store className="h-3.5 w-3.5" /> },
  { key: 'sales', label: 'Sales & Products', icon: <IndianRupee className="h-3.5 w-3.5" /> },
  { key: 'gst_returns', label: 'GST & Returns', icon: <Receipt className="h-3.5 w-3.5" /> },
  { key: 'payments_memberships', label: 'Payments & Memberships', icon: <CreditCard className="h-3.5 w-3.5" /> },
  { key: 'purchases', label: 'Purchases & Suppliers', icon: <ShoppingBag className="h-3.5 w-3.5" /> },
  { key: 'inventory', label: 'Inventory & Transfers', icon: <Boxes className="h-3.5 w-3.5" /> },
  { key: 'audits', label: 'Stock Audits', icon: <ClipboardCheck className="h-3.5 w-3.5" /> },
  { key: 'hr_logs', label: 'HR, Payroll & Logs', icon: <Users className="h-3.5 w-3.5" /> },
];

export function CompanyReportsView() {
  const { user, selection, pushToast } = useErp();
  const activeFy = getFinancialYearBounds(new Date(), 4);

  const [tab, setTab] = useState<CompanyReportTab>('overview');
  const [fyFilter, setFyFilter] = useState(String(activeFy.fyStartYear));
  const [storeFilter, setStoreFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const storesQuery = useQuery({
    queryKey: ['company-report-stores', user?.companyId],
    enabled: Boolean(user?.companyId),
    queryFn: () => apiFetch<Array<{ id: string; code: string; location_id: string; locations?: { name?: string } | null }>>('/stores'),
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
        return { title: 'Consolidated Sales Invoices Report', filename: 'company-sales-invoices', rows: d.salesInvoices };
      case 'gst_returns':
        return { title: 'GST Tax Summary Report', filename: 'company-gst-summary', rows: d.salesInvoices };
      case 'payments_memberships':
        return { title: 'Payment Collection Reconciliation', filename: 'company-payments-summary', rows: d.paymentTransactions };
      case 'purchases':
        return { title: 'Consolidated Purchase Orders Report', filename: 'company-purchases', rows: d.purchasesReport };
      case 'inventory':
        return { title: 'Store-Wise Stock Valuation Report', filename: 'company-stock-valuation', rows: d.stockReport };
      case 'audits':
        return { title: 'Stock Audit Variance Report', filename: 'company-audit-variance', rows: d.auditVariances };
      case 'hr_logs':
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
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (activeExportData.rows.length === 0) {
                pushToast({ title: 'Nothing to export', description: 'No rows in the current report tab.', variant: 'warning' });
                return;
              }
              downloadReportCsv(activeExportData.rows, activeExportData.filename);
              pushToast({ title: 'CSV report exported', description: `${activeExportData.rows.length} rows saved.`, variant: 'success' });
            }}
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (activeExportData.rows.length === 0) {
                pushToast({ title: 'Nothing to export', description: 'No rows in the current report tab.', variant: 'warning' });
                return;
              }
              downloadReportExcel(activeExportData.rows, activeExportData.filename);
              pushToast({ title: 'Excel report exported', description: `${activeExportData.rows.length} rows saved.`, variant: 'success' });
            }}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Excel
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (activeExportData.rows.length === 0) {
                pushToast({ title: 'Nothing to print', description: 'No rows in the current report tab.', variant: 'warning' });
                return;
              }
              printReportRows(activeExportData.title, activeExportData.rows);
              pushToast({ title: 'Print view opened', description: activeExportData.title, variant: 'info' });
            }}
          >
            <Printer className="h-3.5 w-3.5" />
            Print / PDF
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

      {/* Report Category Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 p-2">
        {REPORT_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              tab === t.key
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Overview & Store Comparison */}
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
              <CardTitle>Store-Wise Consolidated Report</CardTitle>
              <Badge variant="neutral">{data.storeComparison.length} stores</Badge>
            </CardHeader>
            <CardContent>
              <DataTable data={data.storeComparison} columns={STORE_COMPARISON_COLS} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Payment Method Breakdown</CardTitle>
            </CardHeader>
            <CardContent>
              <DataTable data={data.paymentsSummary} columns={PAYMENT_SUMMARY_COLS} />
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 2: Sales & Product Performance */}
      {tab === 'sales' && (
        <div className="space-y-4">
          {dailyChartData.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Consolidated Daily Sales &amp; GST Trend (INR)</CardTitle>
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
              <CardTitle>Top-Selling Products Report</CardTitle>
              <Badge variant="neutral">{data.productSales.length} SKUs</Badge>
            </CardHeader>
            <CardContent>
              <DataTable data={data.productSales} columns={PRODUCT_SALES_COLS} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Consolidated Sales Invoices</CardTitle>
              <Badge variant="neutral">{data.salesInvoices.length} invoices</Badge>
            </CardHeader>
            <CardContent>
              <DataTable data={data.salesInvoices} columns={INVOICE_COLS} />
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 3: GST & Returns */}
      {tab === 'gst_returns' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <KpiCard label="Total Taxable Value" value={formatInrFromMinor(Math.max(0, s.totalSalesMinor - s.totalTaxMinor))} icon={<IndianRupee className="h-4 w-4" />} />
            <KpiCard label="GST Collected" value={formatInrFromMinor(s.totalTaxMinor)} icon={<Receipt className="h-4 w-4" />} />
            <KpiCard label={`Sales Returns (${s.returnsCount})`} value={formatInrFromMinor(s.returnsMinor)} icon={<Activity className="h-4 w-4" />} />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>GST Tax Invoice Register</CardTitle>
            </CardHeader>
            <CardContent>
              <DataTable data={data.salesInvoices} columns={INVOICE_COLS} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Sales Returns &amp; Refunds Report</CardTitle>
            </CardHeader>
            <CardContent>
              <DataTable data={data.returnsReport} columns={RETURNS_COLS} />
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 4: Payments & Memberships */}
      {tab === 'payments_memberships' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <KpiCard label="Total Collections" value={formatInrFromMinor(s.totalCollectionMinor)} icon={<CreditCard className="h-4 w-4" />} />
            <KpiCard label="Cash Collection" value={formatInrFromMinor(s.cashCollectionMinor)} icon={<IndianRupee className="h-4 w-4" />} />
            <KpiCard label="UPI / Card / Digital" value={formatInrFromMinor(s.digitalCollectionMinor)} icon={<CreditCard className="h-4 w-4" />} />
            <KpiCard label={`Active 1-Yr Members (${s.activeMembershipsCount})`} value={formatInrFromMinor(s.membershipFeesMinor)} icon={<Award className="h-4 w-4" />} />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Payment Reconciliation by Method</CardTitle>
            </CardHeader>
            <CardContent>
              <DataTable data={data.paymentsSummary} columns={PAYMENT_SUMMARY_COLS} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Customer 1-Year Membership Fees &amp; Renewals Report</CardTitle>
              <Badge variant="neutral">{data.membershipsReport.length} members</Badge>
            </CardHeader>
            <CardContent>
              <DataTable data={data.membershipsReport} columns={MEMBERSHIP_REPORT_COLS} />
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 5: Purchases & Suppliers */}
      {tab === 'purchases' && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Supplier-Wise Purchase Summary</CardTitle>
              <Badge variant="neutral">{data.supplierSummary.length} suppliers</Badge>
            </CardHeader>
            <CardContent>
              <DataTable data={data.supplierSummary} columns={SUPPLIER_COLS} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Purchase Orders &amp; Goods Receipts (GRN)</CardTitle>
              <Badge variant="neutral">{data.purchasesReport.length} POs</Badge>
            </CardHeader>
            <CardContent>
              <DataTable data={data.purchasesReport} columns={PURCHASE_COLS} />
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 6: Inventory, Movements & Transfers */}
      {tab === 'inventory' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <KpiCard label="Total Units in Stock" value={s.stockUnits} icon={<Boxes className="h-4 w-4" />} />
            <KpiCard label="Inventory Retail Value" value={formatInrFromMinor(s.inventoryValuationMinor)} icon={<IndianRupee className="h-4 w-4" />} />
            <KpiCard label="Low / Zero Stock SKUs" value={s.lowStockCount} icon={<Boxes className="h-4 w-4" />} />
            <KpiCard label="In-Transit / Pending Transfers" value={`${s.inTransitTransfersCount} / ${s.pendingTransfersCount}`} icon={<Store className="h-4 w-4" />} />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Current Stock &amp; Valuation (`report_stock`)</CardTitle>
              <Badge variant="neutral">{data.stockReport.length} lines</Badge>
            </CardHeader>
            <CardContent>
              <DataTable data={data.stockReport} columns={STOCK_COLS} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Store-to-Store Stock Transfers</CardTitle>
              <Badge variant="neutral">{data.stockTransfers.length} transfers</Badge>
            </CardHeader>
            <CardContent>
              <DataTable data={data.stockTransfers} columns={TRANSFER_COLS} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Auditable Stock Movement History</CardTitle>
              <Badge variant="neutral">{data.stockMovements.length} movements</Badge>
            </CardHeader>
            <CardContent>
              <DataTable data={data.stockMovements} columns={MOVEMENT_COLS} />
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 7: Stock Audits */}
      {tab === 'audits' && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Stock Audit Sessions</CardTitle>
              <Badge variant="neutral">{data.auditSessions.length} sessions</Badge>
            </CardHeader>
            <CardContent>
              <DataTable data={data.auditSessions} columns={AUDIT_SESSION_COLS} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Stock Audit Variance Report (`report_audit`)</CardTitle>
              <Badge variant="neutral">{data.auditVariances.length} lines</Badge>
            </CardHeader>
            <CardContent>
              <DataTable data={data.auditVariances} columns={AUDIT_VARIANCE_COLS} />
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 8: HR, Payroll & Activity Logs */}
      {tab === 'hr_logs' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <KpiCard label="Active Employees" value={s.activeEmployees} icon={<Users className="h-4 w-4" />} />
            <KpiCard label={`Payroll Runs (${s.payrollRunsCount})`} value={formatInrFromMinor(s.payrollNetMinor)} icon={<IndianRupee className="h-4 w-4" />} />
            <KpiCard label="Pending Leave Requests" value={s.pendingLeavesCount} icon={<Activity className="h-4 w-4" />} />
            <KpiCard label="Pending Advance Requests" value={s.pendingAdvancesCount} icon={<Activity className="h-4 w-4" />} />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Monthly Payroll Runs Summary</CardTitle>
              <Badge variant="neutral">{data.payrollRuns.length} runs</Badge>
            </CardHeader>
            <CardContent>
              <DataTable data={data.payrollRuns} columns={PAYROLL_RUN_COLS} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Employee &amp; Administrative Activity Audit Logs</CardTitle>
              <Badge variant="neutral">{data.activityLogs.length} events</Badge>
            </CardHeader>
            <CardContent>
              <DataTable data={data.activityLogs} columns={ACTIVITY_LOG_COLS} />
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}