'use client';

import React from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Badge, Card, CardContent, CardHeader, CardTitle, DataTable, ErrorState, LoadingSkeleton } from '@multi-store-retail-erp/ui';
import { useCatalog } from '../../hooks/use-catalog';
import { formatMoney } from '../../lib/formatters';
import type { CatalogProductRow } from '../../types/catalog';

const COLUMNS: ColumnDef<CatalogProductRow, unknown>[] = [
  {
    accessorKey: 'productCode',
    header: 'Code',
    cell: ({ row }) => <span className="font-mono font-semibold">{row.original.productCode || '—'}</span>,
  },
  { accessorKey: 'sku', header: 'SKU' },
  { accessorKey: 'name', header: 'Product Name' },
  {
    id: 'category',
    header: 'Category / Sub-Category',
    cell: ({ row }) => {
      const cat = row.original.categoryName;
      const sub = row.original.subCategory;
      if (!cat && !sub) return '—';
      return (
        <div className="text-xs">
          <div className="font-medium text-slate-800 dark:text-slate-100">{cat || '—'}</div>
          {sub && <div className="text-slate-500">{sub}</div>}
        </div>
      );
    },
  },
  {
    id: 'collection',
    header: 'Collection / Season',
    cell: ({ row }) => {
      const col = row.original.collection;
      const seas = row.original.seasonality;
      if (!col && !seas) return '—';
      return (
        <div className="text-xs">
          <div>{col || '—'}</div>
          {seas && <div className="text-slate-500">{seas}</div>}
        </div>
      );
    },
  },
  {
    id: 'segment',
    header: 'Gender / Size',
    cell: ({ row }) => {
      const g = row.original.gender;
      const sz = row.original.size;
      if (!g && !sz) return '—';
      return (
        <div className="flex items-center gap-1.5">
          {g && <span className="text-xs">{g}</span>}
          {sz && <Badge variant="neutral">{sz}</Badge>}
        </div>
      );
    },
  },
  { accessorKey: 'barcode', header: 'Barcode', cell: ({ row }) => row.original.barcode || '—' },
  { accessorKey: 'hsn', header: 'HSN', cell: ({ row }) => row.original.hsn || '—' },
  {
    accessorKey: 'purchasePriceMinor',
    header: 'Purchase',
    cell: ({ row }) =>
      row.original.purchasePriceMinor ? (
        <span className="tabular-nums text-slate-600 dark:text-slate-300">
          {formatMoney(row.original.purchasePriceMinor)}
        </span>
      ) : (
        '—'
      ),
  },
  {
    accessorKey: 'mrpMinor',
    header: 'MRP',
    cell: ({ row }) => (
      <span className="tabular-nums">{formatMoney(row.original.mrpMinor ?? row.original.sellingPriceMinor)}</span>
    ),
  },
  {
    accessorKey: 'sellingPriceMinor',
    header: 'Selling Price',
    cell: ({ row }) => <span className="font-semibold tabular-nums">{formatMoney(row.original.sellingPriceMinor)}</span>,
  },
  {
    accessorKey: 'active',
    header: 'Status',
    cell: ({ row }) => (
      <Badge variant={row.original.active ? 'success' : 'neutral'}>
        {row.original.active ? 'Active' : 'Inactive'}
      </Badge>
    ),
  },
];

export function CatalogView() {
  const query = useCatalog();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Corporate Product Catalog &amp; Variants</CardTitle>
        <Badge variant="neutral">{query.data?.length ?? 0} SKUs</Badge>
      </CardHeader>
      <CardContent>
        {query.isLoading && <LoadingSkeleton rows={5} />}
        {query.isError && (
          <ErrorState
            message={query.error instanceof Error ? query.error.message : 'Failed to load catalog'}
            onRetry={() => void query.refetch()}
          />
        )}
        {query.data && (
          <DataTable
            data={query.data}
            columns={COLUMNS}
            searchPlaceholder="Search Code, SKU, product name, category, barcode..."
          />
        )}
      </CardContent>
    </Card>
  );
}
