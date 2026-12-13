'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toCsv } from '@multi-store-retail-erp/report-engine';
import { generateIdempotencyKey } from '@multi-store-retail-erp/utils';
import {
  apiFetch,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DataTable,
  Input,
  LoadingSkeleton,
  Select,
  useErp,
} from '@multi-store-retail-erp/ui';
import type { ColumnDef } from '@tanstack/react-table';
import { useCatalog } from '../../hooks/use-catalog';
import { postStockMovement } from '../../services/back-office.service';

interface StockBalanceRow {
  location_id: string;
  variant_id: string;
  quantity: number;
  product_variants?: { sku?: string; products?: { name?: string } | null } | null;
}

const COLUMNS: ColumnDef<StockBalanceRow, unknown>[] = [
  { id: 'sku', header: 'SKU', cell: ({ row }) => row.original.product_variants?.sku ?? row.original.variant_id.slice(0, 8) },
  { id: 'name', header: 'Product', cell: ({ row }) => row.original.product_variants?.products?.name ?? '—' },
  { accessorKey: 'location_id', header: 'Location', cell: ({ row }) => row.original.location_id.slice(0, 8) },
  { accessorKey: 'quantity', header: 'On Hand Qty' },
];

export function StockLedgerView() {
  const { selection, user, pushToast } = useErp();
  const qc = useQueryClient();
  const catalogQuery = useCatalog();
  const balancesQuery = useQuery({
    queryKey: ['inventory-balances', selection.locationId],
    queryFn: () =>
      apiFetch<StockBalanceRow[]>(
        selection.locationId ? `/inventory/balances?locationId=${selection.locationId}` : '/inventory/balances',
      ),
  });

  const [variantId, setVariantId] = useState('');
  const [kind, setKind] = useState<'inward' | 'outward' | 'transfer'>('inward');
  const [destinationLocationId, setDestinationLocationId] = useState('');
  const [quantity, setQuantity] = useState('10');
  const [reason, setReason] = useState('Opening / Store replenishment');

  async function handleMove(e: React.FormEvent) {
    e.preventDefault();
    const loc = selection.locationId || user?.locationIds[0];
    const targetVar = variantId || catalogQuery.data?.[0]?.variantId;
    if (!loc || !targetVar) {
      pushToast({ title: 'Select location and product variant', variant: 'warning' });
      return;
    }
    try {
      await postStockMovement({
        locationId: loc,
        destinationLocationId: kind === 'transfer' ? destinationLocationId : undefined,
        kind,
        idempotencyKey: generateIdempotencyKey('bo-move'),
        reason,
        items: [{ variantId: targetVar, quantity: Number(quantity), unitCostMinor: 0 }],
      });
      await qc.invalidateQueries({ queryKey: ['inventory-balances'] });
      pushToast({ title: 'Stock movement posted', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Movement rejected', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  function exportCsv() {
    const rows = (balancesQuery.data ?? []).map((b) => ({
      sku: b.product_variants?.sku ?? b.variant_id,
      name: b.product_variants?.products?.name ?? '',
      locationId: b.location_id,
      quantity: b.quantity,
    }));
    const csv = toCsv(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'stock-balances.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Post Atomic Stock Movement</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleMove} className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
            <Select
              label="Product / Variant"
              aria-label="Product variant"
              value={variantId || catalogQuery.data?.[0]?.variantId || ''}
              onChange={(e) => setVariantId(e.target.value)}
            >
              {(catalogQuery.data ?? []).map((p) => (
                <option key={p.variantId} value={p.variantId}>
                  {p.sku} — {p.name}
                </option>
              ))}
            </Select>
            <Select
              label="Movement Type"
              aria-label="Movement kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as 'inward' | 'outward' | 'transfer')}
            >
              <option value="inward">Stock Inward</option>
              <option value="outward">Stock Outward</option>
              <option value="transfer">Location Transfer</option>
            </Select>
            {kind === 'transfer' ? (
              <Select
                label="Destination Store"
                aria-label="Destination location"
                value={destinationLocationId}
                onChange={(e) => setDestinationLocationId(e.target.value)}
              >
                <option value="">Select destination...</option>
                {(user?.locationIds ?? []).map((loc) => (
                  <option key={loc} value={loc}>
                    Loc {loc.slice(0, 8)}
                  </option>
                ))}
              </Select>
            ) : (
              <Input label="Movement Reason" placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
            )}
            <Input
              label="Quantity"
              required
              type="number"
              min="0.001"
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
            <Button type="submit">Post Movement</Button>
            <Button type="button" variant="outline" onClick={exportCsv}>
              Export CSV
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Current Stock Balances</CardTitle>
        </CardHeader>
        <CardContent>
          {balancesQuery.isLoading ? (
            <LoadingSkeleton rows={5} />
          ) : (
            <DataTable data={balancesQuery.data ?? []} columns={COLUMNS} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
