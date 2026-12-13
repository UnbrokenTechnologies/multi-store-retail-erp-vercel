'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, Boxes, Download, History } from 'lucide-react';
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
  KpiCard,
  LoadingSkeleton,
  useErp,
} from '@multi-store-retail-erp/ui';

interface StockReportRow {
  tenant_id: string;
  location_id: string;
  variant_id: string;
  quantity: number;
}

interface MovementRow {
  id: string;
  location_id: string;
  variant_id: string;
  quantity_delta: number;
  reason: string;
  created_at: string;
}

const STOCK_COLS: ColumnDef<StockReportRow, unknown>[] = [
  { accessorKey: 'variant_id', header: 'Variant', cell: ({ row }) => row.original.variant_id.slice(0, 8) },
  { accessorKey: 'location_id', header: 'Location', cell: ({ row }) => row.original.location_id.slice(0, 8) },
  {
    accessorKey: 'quantity',
    header: 'Current Stock',
    cell: ({ row }) => (
      <Badge variant={Number(row.original.quantity) <= 5 ? 'warning' : 'success'}>
        {row.original.quantity}
      </Badge>
    ),
  },
];

const MOVE_COLS: ColumnDef<MovementRow, unknown>[] = [
  { accessorKey: 'created_at', header: 'Date', cell: ({ row }) => new Date(row.original.created_at).toLocaleString() },
  { accessorKey: 'variant_id', header: 'Variant', cell: ({ row }) => row.original.variant_id.slice(0, 8) },
  { accessorKey: 'quantity_delta', header: 'Delta' },
  { accessorKey: 'reason', header: 'Reason' },
];

export function InventoryReportsView() {
  const { selection, user, pushToast } = useErp();
  const qParam = selection.locationId ? `?locationId=${encodeURIComponent(selection.locationId)}` : '';

  const stockQuery = useQuery({
    queryKey: ['report-stock', selection.locationId, user?.companyId],
    enabled: Boolean(user?.companyId),
    queryFn: () => apiFetch<StockReportRow[]>(`/reports/stock${qParam}`),
  });
  const movesQuery = useQuery({
    queryKey: ['report-movements', selection.locationId, user?.companyId],
    enabled: Boolean(user?.companyId),
    queryFn: () => apiFetch<MovementRow[]>(`/inventory/movements${qParam}`),
  });

  if (stockQuery.isLoading || movesQuery.isLoading) return <LoadingSkeleton rows={5} />;

  const stockRows = stockQuery.data ?? [];
  const moveRows = movesQuery.data ?? [];
  const lowStockCount = stockRows.filter((r) => Number(r.quantity) <= 5).length;

  function exportStock() {
    if (stockRows.length === 0) {
      pushToast({ title: 'Nothing to export', description: 'No stock balance lines available.', variant: 'warning' });
      return;
    }
    const csv = toCsv(stockRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'inventory-report.csv';
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ title: 'Inventory CSV exported', description: `${stockRows.length} stock rows saved.`, variant: 'success' });
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <KpiCard label="Tracked Stock Lines" value={stockRows.length} icon={<Boxes className="h-4 w-4" />} />
        <KpiCard label="Low Stock Items (<=5)" value={lowStockCount} icon={<AlertTriangle className="h-4 w-4" />} />
        <KpiCard label="Recorded Movements" value={moveRows.length} icon={<History className="h-4 w-4" />} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Current Stock Summary (`report_stock`)</CardTitle>
          <Button size="sm" variant="outline" onClick={exportStock}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
        </CardHeader>
        <CardContent>
          <DataTable data={stockRows} columns={STOCK_COLS} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Auditable Stock Movement Ledger</CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable data={moveRows} columns={MOVE_COLS} />
        </CardContent>
      </Card>
    </div>
  );
}
