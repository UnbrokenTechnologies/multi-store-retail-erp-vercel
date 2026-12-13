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

interface StoreRow {
  id: string;
  code: string;
  location_id: string;
  locations?: { name: string; kind: string } | null;
  metadata?: {
    stateCode?: string;
    address?: string;
    openingHours?: string;
    gstin?: string;
    active?: boolean;
  };
}

interface BranchRow {
  id: string;
  name: string;
  code: string;
  region?: string;
  stateCode?: string;
}

interface RegisterRow {
  id: string;
  code: string;
  location_id: string;
  metadata?: { name?: string; printerConfig?: { paperFormat?: string }; active?: boolean };
  sequences?: Array<{ document_type: string; next_value: number }>;
}

export function StoresCountersView() {
  const { user, pushToast } = useErp();
  const qc = useQueryClient();

  const storesQuery = useQuery({
    queryKey: ['stores'],
    queryFn: () => apiFetch<StoreRow[]>('/stores'),
  });
  const branchesQuery = useQuery({
    queryKey: ['branches'],
    queryFn: () => apiFetch<BranchRow[]>('/stores/branches'),
  });
  const registersQuery = useQuery({
    queryKey: ['company-registers', user?.companyId],
    enabled: Boolean(user?.companyId),
    queryFn: () => apiFetch<RegisterRow[]>('/registers'),
  });

  const [storeName, setStoreName] = useState('');
  const [storeCode, setStoreCode] = useState('');
  const [storeStateCode, setStoreStateCode] = useState('27');
  const [storeAddress, setStoreAddress] = useState('');
  const [storeHours, setStoreHours] = useState('09:00 - 21:00');
  const [branchId, setBranchId] = useState('');
  const [hasStockroom, setHasStockroom] = useState(false);

  const [branchName, setBranchName] = useState('');
  const [branchCode, setBranchCode] = useState('');
  const [branchRegion, setBranchRegion] = useState('');

  const [regLocationId, setRegLocationId] = useState('');
  const [regCode, setRegCode] = useState('');
  const [regName, setRegName] = useState('');
  const [paperFormat, setPaperFormat] = useState('80mm');

  async function createBranch(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/stores/branches', {
        method: 'POST',
        body: { name: branchName, code: branchCode, region: branchRegion || undefined },
      });
      setBranchName('');
      setBranchCode('');
      setBranchRegion('');
      await qc.invalidateQueries({ queryKey: ['branches'] });
      pushToast({ title: 'Regional branch created', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Branch creation failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  async function createStore(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/stores', {
        method: 'POST',
        body: {
          name: storeName,
          code: storeCode,
          branchId: branchId || undefined,
          stateCode: storeStateCode,
          address: storeAddress || undefined,
          openingHours: storeHours,
          hasStockroom,
        },
      });
      setStoreName('');
      setStoreCode('');
      setStoreAddress('');
      await qc.invalidateQueries({ queryKey: ['stores'] });
      await qc.invalidateQueries({ queryKey: ['warehouses'] });
      pushToast({ title: 'Retail store created', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Store creation failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  async function toggleStoreActive(store: StoreRow) {
    const nextActive = store.metadata?.active === false;
    try {
      await apiFetch(`/stores/${store.id}`, {
        method: 'PATCH',
        body: { active: nextActive },
      });
      await qc.invalidateQueries({ queryKey: ['stores'] });
      pushToast({ title: nextActive ? 'Store activated' : 'Store deactivated', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Update failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  async function createRegister(e: React.FormEvent) {
    e.preventDefault();
    const loc = regLocationId || storesQuery.data?.[0]?.location_id;
    if (!loc) return;
    try {
      await apiFetch('/registers', {
        method: 'POST',
        body: {
          locationId: loc,
          code: regCode,
          name: regName || regCode,
          printerConfig: { paperFormat },
        },
      });
      setRegCode('');
      setRegName('');
      await qc.invalidateQueries({ queryKey: ['company-registers'] });
      pushToast({ title: 'Billing counter created', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Counter creation failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  if (storesQuery.isLoading) return <LoadingSkeleton rows={5} />;

  const storeColumns: ColumnDef<StoreRow, unknown>[] = [
    { accessorKey: 'code', header: 'Store Code' },
    { id: 'name', header: 'Store Name', cell: ({ row }) => row.original.locations?.name ?? 'Store' },
    { id: 'state', header: 'State', cell: ({ row }) => row.original.metadata?.stateCode ?? '27' },
    { id: 'hours', header: 'Hours', cell: ({ row }) => row.original.metadata?.openingHours ?? '09:00 - 21:00' },
    {
      id: 'status',
      header: 'Status',
      cell: ({ row }) => {
        const active = row.original.metadata?.active !== false;
        return <Badge variant={active ? 'success' : 'error'}>{active ? 'Active' : 'Inactive'}</Badge>;
      },
    },
    {
      id: 'action',
      header: 'Action',
      cell: ({ row }) => (
        <Button size="sm" variant="outline" onClick={() => void toggleStoreActive(row.original)}>
          {row.original.metadata?.active !== false ? 'Deactivate' : 'Activate'}
        </Button>
      ),
    },
  ];

  const registerColumns: ColumnDef<RegisterRow, unknown>[] = [
    { accessorKey: 'code', header: 'Counter Code' },
    { id: 'name', header: 'Counter Label', cell: ({ row }) => row.original.metadata?.name ?? row.original.code },
    {
      id: 'store',
      header: 'Store',
      cell: ({ row }) =>
        storesQuery.data?.find((s) => s.location_id === row.original.location_id)?.code ??
        row.original.location_id.slice(0, 8),
    },
    {
      id: 'printer',
      header: 'Printer',
      cell: ({ row }) => row.original.metadata?.printerConfig?.paperFormat ?? '80mm',
    },
    {
      id: 'seq',
      header: 'Next Invoice #',
      cell: ({ row }) =>
        row.original.sequences?.find((s) => s.document_type === 'sales_invoice')?.next_value ?? 1,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Create Retail Store</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={createStore} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input label="Store Name" required placeholder="Store Name" value={storeName} onChange={(e) => setStoreName(e.target.value)} />
                <Input label="Unique Store Code" required placeholder="STR-002" value={storeCode} onChange={(e) => setStoreCode(e.target.value.toUpperCase())} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Select label="Regional Branch" aria-label="Branch" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                  <option value="">No Branch</option>
                  {(branchesQuery.data ?? []).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} · {b.name}
                    </option>
                  ))}
                </Select>
                <Input label="State Code" required maxLength={2} placeholder="27" value={storeStateCode} onChange={(e) => setStoreStateCode(e.target.value)} />
                <Input label="Store Hours" placeholder="09:00 - 21:00" value={storeHours} onChange={(e) => setStoreHours(e.target.value)} />
              </div>
              <Input label="Store Street Address" placeholder="Address, City, PIN" value={storeAddress} onChange={(e) => setStoreAddress(e.target.value)} />
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input type="checkbox" checked={hasStockroom} onChange={(e) => setHasStockroom(e.target.checked)} />
                Create optional store stockroom location
              </label>
              <Button type="submit">Create Store</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Regional Branches &amp; Billing Counters</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={createBranch} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <Input label="Branch Name" required placeholder="West Zone" value={branchName} onChange={(e) => setBranchName(e.target.value)} />
              <Input label="Branch Code" required placeholder="BR-W" value={branchCode} onChange={(e) => setBranchCode(e.target.value.toUpperCase())} />
              <Input label="Region / State" placeholder="Maharashtra" value={branchRegion} onChange={(e) => setBranchRegion(e.target.value)} />
              <Button type="submit" variant="outline">Add Branch</Button>
            </form>

            <form onSubmit={createRegister} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end pt-3 border-t border-[#E2E8F0] dark:border-slate-800">
              <Select label="Store" aria-label="Store for counter" value={regLocationId || storesQuery.data?.[0]?.location_id || ''} onChange={(e) => setRegLocationId(e.target.value)}>
                {(storesQuery.data ?? []).map((s) => (
                  <option key={s.id} value={s.location_id}>
                    {s.code}
                  </option>
                ))}
              </Select>
              <Input label="Counter Code" required placeholder="POS-02" value={regCode} onChange={(e) => setRegCode(e.target.value.toUpperCase())} />
              <Select label="Printer Paper" aria-label="Printer paper" value={paperFormat} onChange={(e) => setPaperFormat(e.target.value)}>
                <option value="80mm">80mm Thermal</option>
                <option value="58mm">58mm Thermal</option>
                <option value="A4">A4 Laser</option>
              </Select>
              <Button type="submit">Add Counter</Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Retail Stores Directory ({storesQuery.data?.length ?? 0})</CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable data={storesQuery.data ?? []} columns={storeColumns} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Billing Counters &amp; Invoice Sequences ({registersQuery.data?.length ?? 0})</CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable data={registersQuery.data ?? []} columns={registerColumns} />
        </CardContent>
      </Card>
    </div>
  );
}
