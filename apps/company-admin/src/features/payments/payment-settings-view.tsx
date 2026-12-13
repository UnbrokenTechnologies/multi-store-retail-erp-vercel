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

interface ProviderResp {
  supported: string[];
  tenantProviders: Array<{ id: string; code: string; mock_mode: boolean }>;
}

interface RegisterRow {
  id: string;
  code: string;
  location_id: string;
}

interface DeviceRow {
  id: string;
  device_key: string;
  register_id: string;
  active: boolean;
}

const DEVICE_COLS: ColumnDef<DeviceRow, unknown>[] = [
  { accessorKey: 'device_key', header: 'Device Key' },
  { accessorKey: 'register_id', header: 'Counter', cell: ({ row }) => row.original.register_id.slice(0, 8) },
  {
    accessorKey: 'active',
    header: 'Status',
    cell: ({ row }) => (
      <Badge variant={row.original.active ? 'success' : 'error'}>
        {row.original.active ? 'Active' : 'Revoked'}
      </Badge>
    ),
  },
];

export function PaymentSettingsView() {
  const { user, selection, pushToast } = useErp();
  const qc = useQueryClient();

  const providersQuery = useQuery({
    queryKey: ['company-providers', user?.companyId],
    enabled: Boolean(user?.companyId),
    queryFn: () => apiFetch<ProviderResp>('/payments/providers'),
  });
  const registersQuery = useQuery({
    queryKey: ['company-registers', user?.companyId],
    enabled: Boolean(user?.companyId),
    queryFn: () => apiFetch<RegisterRow[]>('/registers'),
  });
  const devicesQuery = useQuery({
    queryKey: ['company-devices', user?.companyId],
    enabled: Boolean(user?.companyId),
    queryFn: () => apiFetch<DeviceRow[]>('/devices'),
  });

  const [registerCode, setRegisterCode] = useState('POS-02');
  const [deviceKey, setDeviceKey] = useState('');
  const [registerId, setRegisterId] = useState('');

  async function createRegister(e: React.FormEvent) {
    e.preventDefault();
    const loc = selection.locationId || user?.locationIds[0];
    if (!loc) return;
    try {
      await apiFetch('/registers', { method: 'POST', body: { locationId: loc, code: registerCode } });
      await qc.invalidateQueries({ queryKey: ['company-registers'] });
      pushToast({ title: 'Billing counter added', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  async function registerDevice(e: React.FormEvent) {
    e.preventDefault();
    const reg = registerId || registersQuery.data?.[0]?.id;
    if (!reg) return;
    try {
      await apiFetch('/devices', { method: 'POST', body: { registerId: reg, deviceKey } });
      setDeviceKey('');
      await qc.invalidateQueries({ queryKey: ['company-devices'] });
      pushToast({ title: 'POS device registered', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  if (providersQuery.isLoading) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Configured Payment Gateways &amp; Terminals</CardTitle>
          <Badge variant="warning">MOCK MODE ACTIVE</Badge>
        </CardHeader>
        <CardContent className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {(providersQuery.data?.supported ?? []).map((code) => {
            const cfg = providersQuery.data?.tenantProviders.find((p) => p.code === code);
            return (
              <div
                key={code}
                className="rounded-md border border-[#E2E8F0] dark:border-slate-800 p-3 text-center"
              >
                <div className="text-xs font-semibold uppercase">{code}</div>
                <div className="mt-1">
                  <Badge variant={cfg?.mock_mode !== false ? 'warning' : 'success'}>
                    {cfg?.mock_mode !== false ? 'MOCK' : 'LIVE'}
                  </Badge>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Billing Counters</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <form onSubmit={createRegister} className="flex flex-wrap items-end gap-2">
              <Input
                label="Counter Code"
                required
                placeholder="POS-02"
                value={registerCode}
                onChange={(e) => setRegisterCode(e.target.value.toUpperCase())}
                containerClassName="flex-1 min-w-[180px]"
              />
              <Button type="submit">Add Counter</Button>
            </form>
            <div className="space-y-1.5 text-xs">
              {(registersQuery.data ?? []).map((r) => (
                <div
                  key={r.id}
                  className="flex justify-between rounded border border-[#E2E8F0] dark:border-slate-800 px-3 py-2"
                >
                  <span className="font-semibold">{r.code}</span>
                  <span className="text-slate-500">Store {r.location_id.slice(0, 8)}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Registered POS Devices</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <form onSubmit={registerDevice} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <Select
                label="Assigned Counter"
                aria-label="Counter"
                value={registerId || registersQuery.data?.[0]?.id || ''}
                onChange={(e) => setRegisterId(e.target.value)}
              >
                {(registersQuery.data ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code}
                  </option>
                ))}
              </Select>
              <Input
                label="Terminal / Device Key"
                required
                placeholder="TERM-WIN-01"
                value={deviceKey}
                onChange={(e) => setDeviceKey(e.target.value)}
              />
              <Button type="submit">Bind Device</Button>
            </form>
            <DataTable data={devicesQuery.data ?? []} columns={DEVICE_COLS} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
