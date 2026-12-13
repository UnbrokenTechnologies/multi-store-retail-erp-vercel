'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { BarChart3, Download, IndianRupee, Receipt } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { toCsv, toExcelTsv } from '@multi-store-retail-erp/report-engine';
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
  KpiCard,
  LoadingSkeleton,
  Select,
  useErp,
} from '@multi-store-retail-erp/ui';

interface SalesReportRow {
  tenant_id: string;
  location_id: string;
  day: string;
  invoices: number;
  total_minor: number;
}

const COLUMNS: ColumnDef<SalesReportRow, unknown>[] = [
  { accessorKey: 'day', header: 'Date' },
  {
    accessorKey: 'location_id',
    header: 'Location',
    cell: ({ row }) => row.original.location_id.slice(0, 8),
  },
  { accessorKey: 'invoices', header: 'Invoices' },
  {
    accessorKey: 'total_minor',
    header: 'Revenue',
    cell: ({ row }) => (
      <span className="font-semibold tabular-nums">
        {formatInrFromMinor(Number(row.original.total_minor))}
      </span>
    ),
  },
];

function downloadText(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function PosReportsView() {
  const { selection, user, pushToast } = useErp();
  const activeFy = getFinancialYearBounds(new Date(), 4);
  const [fyFilter, setFyFilter] = useState(String(activeFy.fyStartYear));

  const queryParams = new URLSearchParams();
  if (selection.locationId) queryParams.set('locationId', selection.locationId);
  if (fyFilter !== 'all') queryParams.set('fyStartYear', fyFilter);
  const qs = queryParams.toString();
  const qParam = qs ? `?${qs}` : '';

  const reportQuery = useQuery({
    queryKey: ['pos-sales-report', selection.locationId, user?.companyId, fyFilter],
    enabled: Boolean(user?.companyId),
    queryFn: () => apiFetch<SalesReportRow[]>(`/reports/sales${qParam}`),
  });

  if (!user?.companyId) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-slate-600 dark:text-slate-300">
          Sign in with an authorized store employee account to view POS sales analytics.
        </CardContent>
      </Card>
    );
  }

  if (reportQuery.isLoading) return <LoadingSkeleton rows={5} />;
  if (reportQuery.isError) {
    return (
      <ErrorState
        message={reportQuery.error instanceof Error ? reportQuery.error.message : 'Failed to load POS reports'}
        onRetry={() => void reportQuery.refetch()}
      />
    );
  }

  const rows = reportQuery.data ?? [];
  const totalInvoices = rows.reduce((s, r) => s + Number(r.invoices), 0);
  const totalRevenueMinor = rows.reduce((s, r) => s + Number(r.total_minor), 0);
  const avgTicketMinor = totalInvoices > 0 ? Math.round(totalRevenueMinor / totalInvoices) : 0;

  const chartData = rows.map((r) => ({
    day: r.day,
    revenueInr: Math.round(Number(r.total_minor) / 100),
    invoices: Number(r.invoices),
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold">POS Sales Period</span>
          <Badge variant="primary">
            {fyFilter === 'all' ? 'All FYs' : `${getFinancialYearBounds(Number(fyFilter), 4).label} (Apr–Mar)`}
          </Badge>
        </div>
        <Select
          aria-label="POS financial year filter"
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

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <KpiCard
          label="Total Paid Invoices"
          value={totalInvoices}
          icon={<Receipt className="h-4 w-4" />}
        />
        <KpiCard
          label="Gross Sales Revenue"
          value={formatInrFromMinor(totalRevenueMinor)}
          icon={<IndianRupee className="h-4 w-4" />}
        />
        <KpiCard
          label="Average Bill Value"
          value={formatInrFromMinor(avgTicketMinor)}
          icon={<BarChart3 className="h-4 w-4" />}
        />
      </div>

      {chartData.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Daily Sales Revenue (INR)</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="day" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip />
                <Bar dataKey="revenueInr" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Daily Sales Breakdown</CardTitle>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (rows.length === 0) {
                  pushToast({ title: 'Nothing to export', description: 'No daily sales rows in period.', variant: 'warning' });
                  return;
                }
                downloadText(
                  toCsv(rows.map((r) => ({ ...r, revenueInr: (r.total_minor / 100).toFixed(2) }))),
                  'pos-sales-report.csv',
                  'text/csv;charset=utf-8',
                );
                pushToast({ title: 'POS CSV exported', description: `${rows.length} daily records saved.`, variant: 'success' });
              }}
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (rows.length === 0) {
                  pushToast({ title: 'Nothing to export', description: 'No daily sales rows in period.', variant: 'warning' });
                  return;
                }
                downloadText(
                  toExcelTsv(rows.map((r) => ({ ...r, revenueInr: (r.total_minor / 100).toFixed(2) }))),
                  'pos-sales-report.xls',
                  'application/vnd.ms-excel',
                );
                pushToast({ title: 'POS Excel exported', description: `${rows.length} daily records saved.`, variant: 'success' });
              }}
            >
              <Download className="h-3.5 w-3.5" />
              Excel
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <DataTable
            data={rows}
            columns={COLUMNS}
            emptyTitle="No sales data recorded yet"
            emptyDescription="Paid POS sales aggregated by day will appear here."
          />
        </CardContent>
      </Card>
    </div>
  );
}
