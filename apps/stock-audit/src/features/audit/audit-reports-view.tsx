'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertCircle, CheckCircle2, ClipboardList, Download } from 'lucide-react';
import { toCsv } from '@multi-store-retail-erp/report-engine';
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
  useErp,
} from '@multi-store-retail-erp/ui';

interface AuditReportRow {
  tenant_id: string;
  location_id: string;
  variant_id: string;
  expected: number;
  counted: number;
  variance: number;
}

const COLUMNS: ColumnDef<AuditReportRow, unknown>[] = [
  { accessorKey: 'variant_id', header: 'Variant', cell: ({ row }) => row.original.variant_id.slice(0, 8) },
  { accessorKey: 'location_id', header: 'Location', cell: ({ row }) => row.original.location_id.slice(0, 8) },
  { accessorKey: 'expected', header: 'Expected Qty' },
  { accessorKey: 'counted', header: 'Counted Qty' },
  {
    accessorKey: 'variance',
    header: 'Variance',
    cell: ({ row }) => {
      const v = Number(row.original.variance);
      return (
        <Badge variant={v === 0 ? 'success' : v < 0 ? 'error' : 'warning'}>
          {v > 0 ? `+${v}` : v}
        </Badge>
      );
    },
  },
];

export function AuditReportsView() {
  const { selection, user } = useErp();
  const qParam = selection.locationId ? `?locationId=${encodeURIComponent(selection.locationId)}` : '';

  const query = useQuery({
    queryKey: ['audit-report', selection.locationId, user?.companyId],
    enabled: Boolean(user?.companyId),
    queryFn: () => apiFetch<AuditReportRow[]>(`/reports/audit${qParam}`),
  });

  if (query.isLoading) return <LoadingSkeleton rows={4} />;
  if (query.isError) {
    return (
      <ErrorState
        message={query.error instanceof Error ? query.error.message : 'Failed to load audit report'}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const rows = query.data ?? [];
  const missingCount = rows.filter((r) => Number(r.variance) < 0).length;
  const matchedCount = rows.filter((r) => Number(r.variance) === 0).length;

  function exportCsv() {
    const csv = toCsv(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'stock-audit-variance.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <KpiCard label="Total Audited Counts" value={rows.length} icon={<ClipboardList className="h-4 w-4" />} />
        <KpiCard label="Exact Matches" value={matchedCount} icon={<CheckCircle2 className="h-4 w-4" />} />
        <KpiCard label="Shortage Variances" value={missingCount} icon={<AlertCircle className="h-4 w-4" />} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Stock Audit Variance Report (`report_audit`)</CardTitle>
          <Button size="sm" variant="outline" onClick={exportCsv}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
        </CardHeader>
        <CardContent>
          <DataTable data={rows} columns={COLUMNS} />
        </CardContent>
      </Card>
    </div>
  );
}
