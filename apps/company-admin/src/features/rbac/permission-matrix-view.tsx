'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_ROLE_PERMISSIONS, makePermissionCode } from '@multi-store-retail-erp/rbac';
import type { DefaultRoleName } from '@multi-store-retail-erp/types';
import {
  apiFetch,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Select,
  useErp,
} from '@multi-store-retail-erp/ui';
import { getPermissionMatrixSummary } from '../../lib/rbac-matrix';

interface RoleRecord {
  id: string;
  name: string;
  permissionCodes?: string[];
}

export function PermissionMatrixView() {
  const { pushToast } = useErp();
  const qc = useQueryClient();
  const { modules, actions, defaultRoles } = getPermissionMatrixSummary();
  const [selectedRole, setSelectedRole] = useState<string>('Store Manager');
  const [customRoleName, setCustomRoleName] = useState('');
  const [customPerms, setCustomPerms] = useState<string[]>(['pos.billing:view', 'pos.billing:create']);

  const rolesQuery = useQuery({
    queryKey: ['roles-matrix'],
    queryFn: () => apiFetch<RoleRecord[]>('/roles'),
  });

  const dbRole = rolesQuery.data?.find((r) => r.name === selectedRole);
  const activePerms = new Set(
    dbRole?.permissionCodes?.length
      ? dbRole.permissionCodes
      : (DEFAULT_ROLE_PERMISSIONS[selectedRole as DefaultRoleName] ?? []),
  );

  function toggleCustomPerm(code: string) {
    setCustomPerms((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  }

  async function handleCreateCustomRole(e: React.FormEvent) {
    e.preventDefault();
    if (!customRoleName.trim() || customPerms.length === 0) return;
    try {
      await apiFetch('/roles', {
        method: 'POST',
        body: { name: customRoleName.trim(), permissionCodes: customPerms },
      });
      setCustomRoleName('');
      await qc.invalidateQueries({ queryKey: ['roles-matrix'] });
      await qc.invalidateQueries({ queryKey: ['roles-list'] });
      pushToast({ title: 'Custom role created', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Role creation failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  }

  const allRoleOptions = Array.from(
    new Set([...defaultRoles, ...(rolesQuery.data ?? []).map((r) => r.name)]),
  );

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Create Custom Employee Role</CardTitle>
            <p className="text-xs text-slate-500 mt-0.5">
              All standard &amp; custom roles shown below are synced and assignable in Employees &amp; Salary.
            </p>
          </div>
          <Badge variant="primary">{allRoleOptions.length} Active Roles</Badge>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateCustomRole} className="flex flex-wrap items-end gap-3">
            <Input
              label="Custom Role Name"
              required
              placeholder="e.g. Shift Supervisor"
              value={customRoleName}
              onChange={(e) => setCustomRoleName(e.target.value)}
              containerClassName="w-72"
            />
            <span className="text-xs text-slate-500 pb-2">
              Selected permissions: <strong>{customPerms.length}</strong> (click matrix cells below or submit)
            </span>
            <Button type="submit">Create Custom Role</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <CardTitle>RBAC Permission Matrix (App / Module / Action)</CardTitle>
          <Select
            aria-label="Role selector"
            value={selectedRole}
            onChange={(e) => setSelectedRole(e.target.value)}
            className="w-60"
          >
            {allRoleOptions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </Select>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-slate-800">
                <th className="py-2 px-3 text-left font-semibold">Module</th>
                {actions.map((action) => (
                  <th key={action} className="py-2 px-1.5 text-center font-semibold capitalize whitespace-nowrap">
                    {action.replace('_', ' ')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
              {modules.map((mod) => (
                <tr key={mod}>
                  <td className="py-2 px-3 font-medium whitespace-nowrap">{mod}</td>
                  {actions.map((action) => {
                    const code = makePermissionCode(mod, action);
                    const granted = activePerms.has(code);
                    const inCustom = customPerms.includes(code);
                    return (
                      <td key={action} className="py-1.5 px-1 text-center">
                        <button
                          type="button"
                          onClick={() => toggleCustomPerm(code)}
                          title={`Toggle ${code} for new custom role`}
                          className="cursor-pointer"
                        >
                          <Badge variant={inCustom ? 'primary' : granted ? 'success' : 'neutral'}>
                            {inCustom ? 'New' : granted ? 'Yes' : '—'}
                          </Badge>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
