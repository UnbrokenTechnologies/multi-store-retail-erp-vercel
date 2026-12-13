'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, Button, Card, CardContent, CardHeader, CardTitle, DataTable, Input, LoadingSkeleton, useErp } from '@multi-store-retail-erp/ui';
import type { ColumnDef } from '@tanstack/react-table';

interface SupplierRow {
  id: string;
  name: string;
  details: { gstin?: string; phone?: string; email?: string };
}

const COLUMNS: ColumnDef<SupplierRow, unknown>[] = [
  { accessorKey: 'name', header: 'Supplier Name' },
  { id: 'gstin', header: 'GSTIN', cell: ({ row }) => row.original.details?.gstin || '—' },
  { id: 'phone', header: 'Phone', cell: ({ row }) => row.original.details?.phone || '—' },
  { id: 'email', header: 'Email', cell: ({ row }) => row.original.details?.email || '—' },
];

export function SuppliersView() {
  const { pushToast } = useErp();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => apiFetch<SupplierRow[]>('/suppliers'),
  });

  const [name, setName] = useState('');
  const [gstin, setGstin] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/suppliers', {
        method: 'POST',
        body: { name, gstin: gstin || undefined, phone: phone || undefined, email: email || undefined },
      });
      setName('');
      setGstin('');
      setPhone('');
      setEmail('');
      await qc.invalidateQueries({ queryKey: ['suppliers'] });
      pushToast({ title: 'Supplier added', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Add Supplier</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
            <Input label="Supplier Name" required placeholder="e.g. Apex Distributors" value={name} onChange={(e) => setName(e.target.value)} />
            <Input label="GSTIN" placeholder="15-char GSTIN" value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} />
            <Input label="Phone" placeholder="Contact phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <Input label="Email" type="email" placeholder="billing@supplier.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button type="submit">Create Supplier</Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Supplier Directory</CardTitle>
        </CardHeader>
        <CardContent>
          {query.isLoading ? <LoadingSkeleton rows={4} /> : <DataTable data={query.data ?? []} columns={COLUMNS} />}
        </CardContent>
      </Card>
    </div>
  );
}
