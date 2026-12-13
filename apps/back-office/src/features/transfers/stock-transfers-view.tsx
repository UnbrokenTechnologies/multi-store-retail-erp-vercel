'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  apiFetch,
  Badge,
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
import { useCatalog } from '../../hooks/use-catalog';

interface TransferRow {
  id: string;
  document_no: string;
  status: string;
  source_id: string;
  destination_id: string;
  created_at: string;
  stock_transfers_items?: Array<{ variant_id: string; quantity: number }>;
}

interface StoreOption {
  id: string;
  code: string;
  location_id: string;
  locations?: { name: string } | null;
}

export function StockTransfersView() {
  const { selection, user, pushToast } = useErp();
  const qc = useQueryClient();
  const catalogQuery = useCatalog();

  const storesQuery = useQuery({
    queryKey: ['bo-stores'],
    queryFn: () => apiFetch<StoreOption[]>('/stores'),
  });
  const transfersQuery = useQuery({
    queryKey: ['bo-transfers', user?.companyId],
    enabled: Boolean(user?.companyId),
    queryFn: () => apiFetch<TransferRow[]>('/stock-transfers'),
  });

  const [docNo, setDocNo] = useState(`TRF-${Date.now().toString().slice(-6)}`);
  const [sourceId, setSourceId] = useState('');
  const [destinationId, setDestinationId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState('5');

  async function createTransferRequest(e: React.FormEvent) {
    e.preventDefault();
    const src = sourceId || selection.locationId || storesQuery.data?.[0]?.location_id;
    const dst = destinationId || storesQuery.data?.find((s) => s.location_id !== src)?.location_id;
    const varId = variantId || catalogQuery.data?.[0]?.variantId;
    if (!src || !dst || src === dst || !varId) {
      pushToast({ title: 'Select distinct source and destination stores and a product', variant: 'warning' });
      return;
    }
    try {
      await apiFetch('/stock-transfers', {
        method: 'POST',
        body: {
          documentNo: docNo,
          sourceId: src,
          destinationId: dst,
          submitForApproval: true,
          items: [{ variantId: varId, quantity: Number(quantity), unitCostMinor: 0 }],
        },
      });
      setDocNo(`TRF-${Date.now().toString().slice(-6)}`);
      await qc.invalidateQueries({ queryKey: ['bo-transfers'] });
      pushToast({ title: 'Transfer request submitted for approval', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Transfer creation failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  async function transition(id: string, action: 'approve' | 'dispatch' | 'reject' | 'cancel') {
    try {
      const method = action === 'dispatch' ? 'POST' : 'PATCH';
      await apiFetch(`/stock-transfers/${id}/${action}`, { method });
      await qc.invalidateQueries({ queryKey: ['bo-transfers'] });
      await qc.invalidateQueries({ queryKey: ['inventory-balances'] });
      pushToast({ title: `Transfer ${action} completed`, variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Action failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  async function receiveFull(trf: TransferRow) {
    const items = trf.stock_transfers_items ?? [];
    if (items.length === 0) return;
    try {
      await apiFetch(`/stock-transfers/${trf.id}/receive`, {
        method: 'POST',
        body: {
          documentNo: `TR-REC-${Date.now().toString().slice(-6)}`,
          items: items.map((i) => ({ variantId: i.variant_id, quantity: Number(i.quantity), shortageQuantity: 0 })),
        },
      });
      await qc.invalidateQueries({ queryKey: ['bo-transfers'] });
      await qc.invalidateQueries({ queryKey: ['inventory-balances'] });
      pushToast({ title: 'Transfer received at destination store', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Receive failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  const columns: ColumnDef<TransferRow, unknown>[] = [
    { accessorKey: 'document_no', header: 'Transfer No' },
    { accessorKey: 'source_id', header: 'From Store', cell: ({ row }) => row.original.source_id.slice(0, 8) },
    { accessorKey: 'destination_id', header: 'To Store', cell: ({ row }) => row.original.destination_id.slice(0, 8) },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <Badge
          variant={
            row.original.status === 'received'
              ? 'success'
              : row.original.status === 'rejected' || row.original.status === 'cancelled'
                ? 'error'
                : 'warning'
          }
        >
          {row.original.status}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: 'Workflow Actions',
      cell: ({ row }) => {
        const st = row.original.status;
        return (
          <div className="flex flex-wrap gap-1.5">
            {(st === 'draft' || st === 'pending_approval') && (
              <>
                <Button size="sm" variant="outline" onClick={() => void transition(row.original.id, 'approve')}>
                  Approve &amp; Reserve
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void transition(row.original.id, 'reject')}>
                  Reject
                </Button>
              </>
            )}
            {(st === 'approved' || st === 'reserved') && (
              <>
                <Button size="sm" onClick={() => void transition(row.original.id, 'dispatch')}>
                  Dispatch
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void transition(row.original.id, 'cancel')}>
                  Cancel
                </Button>
              </>
            )}
            {(st === 'dispatched' || st === 'in_transit' || st === 'partially_received') && (
              <Button size="sm" onClick={() => void receiveFull(row.original)}>
                Receive at Destination
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Store-to-Store Stock Transfer Request</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={createTransferRequest} className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
            <Input label="Transfer No" required placeholder="TRF-001" value={docNo} onChange={(e) => setDocNo(e.target.value)} />
            <Select label="Source Store" aria-label="Source store" value={sourceId || selection.locationId || ''} onChange={(e) => setSourceId(e.target.value)}>
              <option value="">Source Store...</option>
              {(storesQuery.data ?? []).map((s) => (
                <option key={s.id} value={s.location_id}>
                  {s.code} · {s.locations?.name ?? 'Store'}
                </option>
              ))}
            </Select>
            <Select label="Destination Store" aria-label="Destination store" value={destinationId} onChange={(e) => setDestinationId(e.target.value)}>
              <option value="">Destination Store...</option>
              {(storesQuery.data ?? []).map((s) => (
                <option key={s.id} value={s.location_id}>
                  {s.code} · {s.locations?.name ?? 'Store'}
                </option>
              ))}
            </Select>
            <Select label="Product / Variant" aria-label="Variant" value={variantId || catalogQuery.data?.[0]?.variantId || ''} onChange={(e) => setVariantId(e.target.value)}>
              {(catalogQuery.data ?? []).map((p) => (
                <option key={p.variantId} value={p.variantId}>
                  {p.sku} — {p.name}
                </option>
              ))}
            </Select>
            <Input label="Transfer Qty" required type="number" min="0.001" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            <Button type="submit">Submit Request</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Active &amp; Historical Stock Transfers</CardTitle>
        </CardHeader>
        <CardContent>
          {transfersQuery.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : (
            <DataTable data={transfersQuery.data ?? []} columns={columns} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
