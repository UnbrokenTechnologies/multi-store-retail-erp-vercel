'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { CheckCircle2, PackageCheck } from 'lucide-react';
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

interface PurchaseOrderRow {
  id: string;
  document_no: string;
  status: string;
  supplier_id: string;
  location_id: string;
  created_at: string;
  purchase_orders_items?: Array<{
    variant_id: string;
    quantity: number;
    unit_cost_minor: number;
  }>;
}

interface SupplierOption {
  id: string;
  name: string;
}

export function PurchasesView() {
  const { selection, user, pushToast } = useErp();
  const qc = useQueryClient();
  const catalogQuery = useCatalog();
  const suppliersQuery = useQuery({
    queryKey: ['po-suppliers', user?.companyId],
    enabled: Boolean(user?.companyId),
    queryFn: () => apiFetch<SupplierOption[]>('/suppliers'),
  });
  const ordersQuery = useQuery({
    queryKey: ['purchase-orders', user?.companyId],
    enabled: Boolean(user?.companyId),
    queryFn: () => apiFetch<PurchaseOrderRow[]>('/purchases/orders'),
  });

  const [documentNo, setDocumentNo] = useState(`PO-${Date.now().toString().slice(-6)}`);
  const [supplierId, setSupplierId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState('10');
  const [unitCostRupees, setUnitCostRupees] = useState('100');

  async function createPo(e: React.FormEvent) {
    e.preventDefault();
    const loc = selection.locationId || user?.locationIds[0];
    const sup = supplierId || suppliersQuery.data?.[0]?.id;
    const varId = variantId || catalogQuery.data?.[0]?.variantId;
    if (!loc || !sup || !varId) {
      pushToast({ title: 'Select supplier, product, and location', variant: 'warning' });
      return;
    }
    try {
      await apiFetch('/purchases/orders', {
        method: 'POST',
        body: {
          documentNo,
          supplierId: sup,
          locationId: loc,
          items: [
            {
              variantId: varId,
              quantity: Number(quantity),
              unitCostMinor: Math.round(Number(unitCostRupees) * 100),
            },
          ],
        },
      });
      setDocumentNo(`PO-${Date.now().toString().slice(-6)}`);
      await qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      pushToast({ title: 'Purchase order created', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'PO failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  async function approvePo(id: string) {
    try {
      await apiFetch(`/purchases/orders/${id}/approve`, { method: 'PATCH' });
      await qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      pushToast({ title: 'Purchase order approved', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Approval failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  async function postGrn(po: PurchaseOrderRow) {
    const items = po.purchase_orders_items ?? [];
    if (items.length === 0) return;
    try {
      await apiFetch('/purchases/grn', {
        method: 'POST',
        body: {
          purchaseOrderId: po.id,
          documentNo: `GRN-${Date.now().toString().slice(-6)}`,
          locationId: po.location_id,
          items: items.map((i) => ({
            variantId: i.variant_id,
            quantity: Number(i.quantity),
            unitCostMinor: Number(i.unit_cost_minor),
          })),
        },
      });
      await qc.invalidateQueries({ queryKey: ['inventory-balances'] });
      pushToast({ title: 'GRN posted & stock incremented', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'GRN failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  const columns: ColumnDef<PurchaseOrderRow, unknown>[] = [
    { accessorKey: 'document_no', header: 'PO Number' },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={row.original.status === 'approved' ? 'success' : 'warning'}>
          {row.original.status}
        </Badge>
      ),
    },
    {
      id: 'lineCount',
      header: 'Lines',
      cell: ({ row }) => row.original.purchase_orders_items?.length ?? 0,
    },
    {
      accessorKey: 'created_at',
      header: 'Created',
      cell: ({ row }) => new Date(row.original.created_at).toLocaleDateString(),
    },
    {
      id: 'actions',
      header: 'Workflow',
      cell: ({ row }) => (
        <div className="flex gap-2">
          {row.original.status === 'draft' && (
            <Button size="sm" variant="outline" onClick={() => void approvePo(row.original.id)}>
              <CheckCircle2 className="h-3.5 w-3.5" />
              Approve
            </Button>
          )}
          <Button size="sm" onClick={() => void postGrn(row.original)}>
            <PackageCheck className="h-3.5 w-3.5" />
            Receive GRN
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Create Purchase Order</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={createPo} className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
            <Input label="PO Number" required placeholder="PO-001" value={documentNo} onChange={(e) => setDocumentNo(e.target.value)} />
            <Select
              label="Supplier"
              aria-label="Supplier"
              value={supplierId || suppliersQuery.data?.[0]?.id || ''}
              onChange={(e) => setSupplierId(e.target.value)}
            >
              {(suppliersQuery.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            <Select
              label="Product / Variant"
              aria-label="Product"
              value={variantId || catalogQuery.data?.[0]?.variantId || ''}
              onChange={(e) => setVariantId(e.target.value)}
            >
              {(catalogQuery.data ?? []).map((p) => (
                <option key={p.variantId} value={p.variantId}>
                  {p.sku} — {p.name}
                </option>
              ))}
            </Select>
            <Input label="Order Qty" required type="number" min="0.001" step="any" placeholder="Qty" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            <Input label="Unit Cost (INR)" required type="number" min="0" step="0.01" placeholder="0.00" value={unitCostRupees} onChange={(e) => setUnitCostRupees(e.target.value)} />
            <Button type="submit">Create PO</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Purchase Orders &amp; Goods Receipt Notes</CardTitle>
        </CardHeader>
        <CardContent>
          {ordersQuery.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : (
            <DataTable
              data={ordersQuery.data ?? []}
              columns={columns}
              searchPlaceholder="Search PO number..."
              emptyTitle="No purchase orders yet"
              emptyDescription="Create a supplier purchase order above and receive goods into stock."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
