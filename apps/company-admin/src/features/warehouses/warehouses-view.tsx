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
  useErp,
} from '@multi-store-retail-erp/ui';

interface WarehouseRow {
  id: string;
  code: string;
  location_id: string;
  created_at: string;
  locations?: { name: string; kind: string } | null;
}

const COLUMNS: ColumnDef<WarehouseRow, unknown>[] = [
  { accessorKey: 'code', header: 'Warehouse Code' },
  { id: 'name', header: 'Name', cell: ({ row }) => row.original.locations?.name ?? 'Warehouse' },
  {
    id: 'kind',
    header: 'Type',
    cell: () => <Badge variant="neutral">Warehouse / Stockroom</Badge>,
  },
  {
    accessorKey: 'created_at',
    header: 'Created',
    cell: ({ row }) => new Date(row.original.created_at).toLocaleDateString(),
  },
];

export function WarehousesView() {
  const { pushToast } = useErp();
  const qc = useQueryClient();

  const warehousesQuery = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => apiFetch<WarehouseRow[]>('/warehouses'),
  });

  const [name, setName] = useState('');
  const [code, setCode] = useState('');

  async function createWarehouse(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/warehouses', { method: 'POST', body: { name, code } });
      setName('');
      setCode('');
      await qc.invalidateQueries({ queryKey: ['warehouses'] });
      pushToast({ title: 'Warehouse / stockroom created', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Warehouse creation failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  }

  if (warehousesQuery.isLoading) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Add Optional Warehouse or Stockroom</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={createWarehouse} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <Input
              label="Warehouse / Stockroom Name"
              required
              placeholder="Central Warehouse"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input
              label="Unique Code"
              required
              placeholder="WH-01"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <Button type="submit">Create Warehouse</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Active Warehouses &amp; Stockrooms ({warehousesQuery.data?.length ?? 0})</CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable
            data={warehousesQuery.data ?? []}
            columns={COLUMNS}
            emptyTitle="No warehouses configured"
            emptyDescription="Warehouses and store stockrooms are optional; create one above if needed."
          />
        </CardContent>
      </Card>
    </div>
  );
}
