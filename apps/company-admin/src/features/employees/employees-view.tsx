'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Eye, EyeOff, FileBadge2, KeyRound, ShieldCheck, UserPlus } from 'lucide-react';
import { formatAadhaarMasked, formatInrFromMinor } from '@multi-store-retail-erp/utils';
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
import {
  countUploadedKycDocs,
  createEmptyEmployeeKycForm,
  EmployeeAvatar,
  EmployeeCorporateProfileFields,
  kycFormToProfilePayload,
  profileToKycForm,
  validateKycFormClient,
  type EmployeeKycFormState,
  type EmployeeProfileData,
} from './employee-kyc-fields';

interface EmployeeApiRow {
  id: string;
  employee_code: string;
  name: string;
  active: boolean;
  created_at: string;
  roleIds?: string[];
  roles?: string[];
  locationIds?: string[];
  profile?: EmployeeProfileData | null;
}

interface RoleApiRow {
  id: string;
  name: string;
}

interface StoreOption {
  id: string;
  code: string;
  location_id: string;
  locations?: { name?: string } | null;
}

interface SalaryStructureRow {
  employeeId: string;
  basicMinor: number;
  hraMinor: number;
  daMinor?: number;
  specialAllowanceMinor?: number;
  conveyanceMinor?: number;
  annualLeaveQuota?: number;
  sickLeaveQuota?: number;
  casualLeaveQuota?: number;
}

export function EmployeesView() {
  const { user, pushToast } = useErp();
  const qc = useQueryClient();

  const employeesQuery = useQuery({
    queryKey: ['employees-list'],
    queryFn: () => apiFetch<EmployeeApiRow[]>('/employees'),
  });
  const rolesQuery = useQuery({
    queryKey: ['roles-list'],
    queryFn: () => apiFetch<RoleApiRow[]>('/roles'),
  });
  const storesQuery = useQuery({
    queryKey: ['stores-list'],
    queryFn: () => apiFetch<StoreOption[]>('/stores'),
  });
  const structuresQuery = useQuery({
    queryKey: ['hr-salary-structures'],
    queryFn: () => apiFetch<SalaryStructureRow[]>('/hr/salary-structures'),
  });

  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [designation, setDesignation] = useState('Cashier');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [roleId, setRoleId] = useState('');
  const [extraRoleIds, setExtraRoleIds] = useState<string[]>([]);
  const [locationId, setLocationId] = useState('');
  const [kycForm, setKycForm] = useState<EmployeeKycFormState>(() => createEmptyEmployeeKycForm());

  const [basicRupees, setBasicRupees] = useState('18000');
  const [hraRupees, setHraRupees] = useState('5000');
  const [allowanceRupees, setAllowanceRupees] = useState('2000');
  const [pfRupees, setPfRupees] = useState('1800');
  const [ptRupees, setPtRupees] = useState('200');
  const [otHourlyRupees, setOtHourlyRupees] = useState('150');
  const [annualLeave, setAnnualLeave] = useState('12');
  const [sickLeave, setSickLeave] = useState('6');
  const [casualLeave, setCasualLeave] = useState('6');

  const [editingProfileEmp, setEditingProfileEmp] = useState<EmployeeApiRow | null>(null);
  const [editEmpName, setEditEmpName] = useState('');
  const [editKycForm, setEditKycForm] = useState<EmployeeKycFormState>(() => createEmptyEmployeeKycForm());

  const [editingRolesEmp, setEditingRolesEmp] = useState<EmployeeApiRow | null>(null);
  const [editRoleIds, setEditRoleIds] = useState<string[]>([]);
  const [editLocationId, setEditLocationId] = useState<string>('');

  const [passwordEmp, setPasswordEmp] = useState<EmployeeApiRow | null>(null);
  const [newEmpPassword, setNewEmpPassword] = useState('');
  const [showNewEmpPassword, setShowNewEmpPassword] = useState(false);

  const structureByEmp = new Map((structuresQuery.data ?? []).map((s) => [s.employeeId, s]));
  const availableRoles = rolesQuery.data ?? [];
  const availableStores = storesQuery.data ?? [];

  const defaultRoleId =
    availableRoles.find((r) => r.name === 'Cashier')?.id ?? availableRoles[0]?.id ?? '';
  const effectivePrimaryRoleId = roleId || defaultRoleId;
  const effectiveLocationId =
    locationId || availableStores[0]?.location_id || user?.locationIds[0] || '';

  function toggleExtraRole(id: string) {
    setExtraRoleIds((prev) => (prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id]));
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    const assignedRoleIds = Array.from(
      new Set([effectivePrimaryRoleId, ...extraRoleIds].filter(Boolean)),
    );
    if (assignedRoleIds.length === 0 || !effectiveLocationId) {
      pushToast({ title: 'Select at least one role and store location', variant: 'warning' });
      return;
    }
    const kycError = validateKycFormClient(kycForm);
    if (kycError) {
      pushToast({ title: 'Invalid KYC / Bank input', description: kycError, variant: 'warning' });
      return;
    }
    try {
      await apiFetch('/employees/invite', {
        method: 'POST',
        body: {
          email,
          name,
          employeeCode,
          designation,
          phone: phone || undefined,
          password: password || undefined,
          roleIds: assignedRoleIds,
          locationIds: [effectiveLocationId],
          profile: kycFormToProfilePayload({
            ...kycForm,
            designation,
            phone,
          }),
          salaryStructure: {
            basicMinor: Math.round(Number(basicRupees || 0) * 100),
            hraMinor: Math.round(Number(hraRupees || 0) * 100),
            specialAllowanceMinor: Math.round(Number(allowanceRupees || 0) * 100),
            pfDeductionMinor: Math.round(Number(pfRupees || 0) * 100),
            professionalTaxMinor: Math.round(Number(ptRupees || 0) * 100),
            overtimeHourlyRateMinor: Math.round(Number(otHourlyRupees || 0) * 100),
            workingDaysBasis: 'calendar_days',
            annualLeaveQuota: Number(annualLeave || 12),
            sickLeaveQuota: Number(sickLeave || 6),
            casualLeaveQuota: Number(casualLeave || 6),
          },
        },
      });
      setEmail('');
      setName('');
      setEmployeeCode('');
      setPhone('');
      setPassword('');
      setShowPassword(false);
      setExtraRoleIds([]);
      setKycForm(createEmptyEmployeeKycForm());
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['employees-list'] }),
        qc.invalidateQueries({ queryKey: ['hr-salary-structures'] }),
      ]);
      pushToast({
        title: 'Employee, KYC & salary structure saved',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Failed to save employee',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  }

  async function handleSaveEmployeeProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProfileEmp) return;
    const kycError = validateKycFormClient(editKycForm);
    if (kycError) {
      pushToast({ title: 'Invalid KYC / Bank input', description: kycError, variant: 'warning' });
      return;
    }
    try {
      await apiFetch(`/employees/${editingProfileEmp.id}/profile`, {
        method: 'PATCH',
        body: {
          name: editEmpName.trim() || undefined,
          profile: kycFormToProfilePayload(editKycForm),
        },
      });
      setEditingProfileEmp(null);
      await qc.invalidateQueries({ queryKey: ['employees-list'] });
      pushToast({ title: 'Employee KYC & corporate profile updated', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Profile update failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  }

  async function handleSaveEmployeeRoles(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRolesEmp || editRoleIds.length === 0) {
      pushToast({ title: 'Select at least one role', variant: 'warning' });
      return;
    }
    try {
      await apiFetch(`/employees/${editingRolesEmp.id}/roles`, {
        method: 'PATCH',
        body: {
          roleIds: editRoleIds,
          locationIds: editLocationId ? [editLocationId] : undefined,
        },
      });
      setEditingRolesEmp(null);
      await qc.invalidateQueries({ queryKey: ['employees-list'] });
      pushToast({ title: 'Employee roles & store updated', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Role update failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  }

  async function handleSetEmployeePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!passwordEmp || newEmpPassword.length < 12) {
      pushToast({ title: 'Password must be at least 12 characters', variant: 'warning' });
      return;
    }
    try {
      await apiFetch(`/employees/${passwordEmp.id}/password`, {
        method: 'PATCH',
        body: { password: newEmpPassword },
      });
      setPasswordEmp(null);
      setNewEmpPassword('');
      setShowNewEmpPassword(false);
      pushToast({ title: `Password updated for ${passwordEmp.name}`, variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Password update failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  }

  async function toggleEmployee(emp: EmployeeApiRow) {
    try {
      await apiFetch(`/employees/${emp.id}/status`, {
        method: 'PATCH',
        body: { active: !emp.active },
      });
      await qc.invalidateQueries({ queryKey: ['employees-list'] });
      pushToast({
        title: emp.active ? 'Employee deactivated' : 'Employee activated',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Status update failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  }

  async function revokeSessions(emp: EmployeeApiRow) {
    try {
      await apiFetch(`/employees/${emp.id}/revoke-sessions`, { method: 'POST' });
      pushToast({ title: `Sessions revoked for ${emp.name}`, variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Session revocation failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  }

  const columns: ColumnDef<EmployeeApiRow, unknown>[] = [
    {
      accessorKey: 'name',
      header: 'Employee',
      cell: ({ row }) => {
        const p = row.original.profile;
        return (
          <div className="flex items-center gap-2.5 min-w-[180px]">
            <EmployeeAvatar photoUrl={p?.employeePhotoUrl} name={row.original.name} />
            <div className="min-w-0">
              <div className="font-semibold text-[#0F172A] dark:text-slate-100 truncate">
                {row.original.name}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {row.original.employee_code}
                {p?.designation ? ` · ${p.designation}` : ''}
                {p?.department ? ` (${p.department})` : ''}
              </div>
            </div>
          </div>
        );
      },
    },
    {
      id: 'personal',
      header: 'Personal & Qualification',
      cell: ({ row }) => {
        const p = row.original.profile;
        return (
          <div className="text-xs space-y-0.5 min-w-[150px]">
            <div className="text-[#0F172A] dark:text-slate-200 truncate">
              {p?.qualification || <span className="text-slate-400">Qualification not set</span>}
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {[
                p?.gender ? p.gender.replace(/_/g, ' ') : null,
                p?.dateOfBirth ? `DOB: ${p.dateOfBirth}` : null,
                p?.phone || null,
              ]
                .filter(Boolean)
                .join(' · ') || '—'}
            </div>
          </div>
        );
      },
    },
    {
      id: 'kycDocs',
      header: 'Aadhaar, PAN & Docs',
      cell: ({ row }) => {
        const p = row.original.profile;
        const docsCount = countUploadedKycDocs(p);
        return (
          <div className="text-xs space-y-1 min-w-[150px]">
            <div className="font-mono text-[11px] text-[#0F172A] dark:text-slate-200">
              UID: {formatAadhaarMasked(p?.aadhaarNumber)}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[11px] text-slate-500">
                PAN: {p?.panNumber || '—'}
              </span>
              <Badge variant={docsCount === 5 ? 'success' : docsCount > 0 ? 'warning' : 'neutral'}>
                {docsCount}/5 Docs
              </Badge>
            </div>
          </div>
        );
      },
    },
    {
      id: 'roles',
      header: 'Assigned Roles',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {(row.original.roles ?? []).length > 0 ? (
            (row.original.roles ?? []).map((r) => (
              <Badge key={r} variant="primary">
                {r}
              </Badge>
            ))
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </div>
      ),
    },
    {
      id: 'grossSalary',
      header: 'Monthly Gross',
      cell: ({ row }) => {
        const s = structureByEmp.get(row.original.id);
        if (!s) return <span className="text-slate-400">Not set</span>;
        const gross =
          s.basicMinor +
          s.hraMinor +
          (s.daMinor ?? 0) +
          (s.specialAllowanceMinor ?? 0) +
          (s.conveyanceMinor ?? 0);
        return <span className="font-medium tabular-nums">{formatInrFromMinor(gross)}</span>;
      },
    },
    {
      id: 'leaves',
      header: 'FY Leave Quota (A/S/C)',
      cell: ({ row }) => {
        const s = structureByEmp.get(row.original.id);
        if (!s) return '—';
        return `${s.annualLeaveQuota ?? 12}/${s.sickLeaveQuota ?? 6}/${s.casualLeaveQuota ?? 6}`;
      },
    },
    {
      accessorKey: 'active',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={row.original.active ? 'success' : 'error'}>
          {row.original.active ? 'Active' : 'Revoked'}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1.5">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setEditingProfileEmp(row.original);
              setEditEmpName(row.original.name);
              setEditKycForm(profileToKycForm(row.original.profile));
            }}
          >
            <FileBadge2 className="h-3.5 w-3.5" />
            Profile &amp; KYC
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setEditingRolesEmp(row.original);
              setEditRoleIds(row.original.roleIds ?? []);
              setEditLocationId(row.original.locationIds?.[0] ?? effectiveLocationId);
            }}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Edit Role
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setPasswordEmp(row.original);
              setNewEmpPassword('');
              setShowNewEmpPassword(false);
            }}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Password
          </Button>
          <Button size="sm" variant="outline" onClick={() => void toggleEmployee(row.original)}>
            {row.original.active ? 'Deactivate' : 'Activate'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void revokeSessions(row.original)}>
            Revoke
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-[#2563EB]" />
            <CardTitle>Add Employee with Role, Password &amp; Salary Structure</CardTitle>
          </div>
          <Badge variant="neutral">Apr–Mar FY Leave Quotas</Badge>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleInvite} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label
                  htmlFor="emp-create-email"
                  className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-1"
                >
                  Work Email
                </label>
                <Input
                  id="emp-create-email"
                  required
                  type="email"
                  placeholder="employee@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div>
                <label
                  htmlFor="emp-create-name"
                  className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-1"
                >
                  Full Name
                </label>
                <Input
                  id="emp-create-name"
                  required
                  placeholder="Full Name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div>
                <label
                  htmlFor="emp-create-code"
                  className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-1"
                >
                  Employee Code
                </label>
                <Input
                  id="emp-create-code"
                  required
                  placeholder="EMP-02"
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value.toUpperCase())}
                />
              </div>
              <div>
                <label
                  htmlFor="emp-create-designation"
                  className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-1"
                >
                  Designation
                </label>
                <Input
                  id="emp-create-designation"
                  placeholder="e.g. Store Cashier"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                />
              </div>
              <div>
                <label
                  htmlFor="emp-create-phone"
                  className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-1"
                >
                  Phone Number
                </label>
                <Input
                  id="emp-create-phone"
                  placeholder="+91 98XXXXXXXX"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div>
                <label
                  htmlFor="emp-create-password"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Login Password (optional, 12+ chars)
                </label>
                <div className="relative">
                  <Input
                    id="emp-create-password"
                    type={showPassword ? 'text' : 'password'}
                    minLength={12}
                    autoComplete="new-password"
                    placeholder="Leave blank to email invite"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide employee password' : 'Show employee password'}
                    title={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-2 p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label
                  htmlFor="emp-create-role"
                  className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-1"
                >
                  Primary Role
                </label>
                <Select
                  id="emp-create-role"
                  aria-label="Employee role"
                  value={effectivePrimaryRoleId}
                  onChange={(e) => setRoleId(e.target.value)}
                >
                  {availableRoles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label
                  htmlFor="emp-create-location"
                  className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-1"
                >
                  Assigned Store / Location
                </label>
                <Select
                  id="emp-create-location"
                  aria-label="Assigned location"
                  value={effectiveLocationId}
                  onChange={(e) => setLocationId(e.target.value)}
                >
                  {availableStores.length > 0
                    ? availableStores.map((st) => (
                        <option key={st.id} value={st.location_id}>
                          {st.code} · {st.locations?.name ?? 'Retail Store'}
                        </option>
                      ))
                    : (user?.locationIds ?? []).map((loc) => (
                        <option key={loc} value={loc}>
                          Location {loc.slice(0, 8)}
                        </option>
                      ))}
                </Select>
              </div>
            </div>

            {availableRoles.length > 1 && (
              <div className="rounded-md border border-[#E2E8F0] dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 px-3 py-2.5">
                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Additional Roles (Optional Multi-Role Assignment)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {availableRoles
                    .filter((r) => r.id !== effectivePrimaryRoleId)
                    .map((r) => {
                      const selected = extraRoleIds.includes(r.id);
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => toggleExtraRole(r.id)}
                          className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
                            selected
                              ? 'bg-[#2563EB] text-white border-[#2563EB]'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-[#E2E8F0] dark:border-slate-700 hover:border-[#2563EB]'
                          }`}
                        >
                          {selected ? `✓ ${r.name}` : r.name}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            <EmployeeCorporateProfileFields
              idPrefix="emp-create"
              value={kycForm}
              onChange={setKycForm}
              onUploadError={(msg) =>
                pushToast({ title: 'Document upload error', description: msg, variant: 'error' })
              }
            />

            <div className="border-t border-[#E2E8F0] dark:border-slate-800 pt-3">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                Salary Structure (INR / Month) &amp; Financial Year Leave Quotas (Apr–Mar)
              </div>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                <Input
                  id="sal-basic"
                  label="Basic (INR)"
                  type="number"
                  min="0"
                  value={basicRupees}
                  onChange={(e) => setBasicRupees(e.target.value)}
                />
                <Input
                  id="sal-hra"
                  label="HRA (INR)"
                  type="number"
                  min="0"
                  value={hraRupees}
                  onChange={(e) => setHraRupees(e.target.value)}
                />
                <Input
                  id="sal-allowance"
                  label="Allowances (INR)"
                  type="number"
                  min="0"
                  value={allowanceRupees}
                  onChange={(e) => setAllowanceRupees(e.target.value)}
                />
                <Input
                  id="sal-pf"
                  label="PF Deduction (INR)"
                  type="number"
                  min="0"
                  value={pfRupees}
                  onChange={(e) => setPfRupees(e.target.value)}
                />
                <Input
                  id="sal-pt"
                  label="Prof. Tax (INR)"
                  type="number"
                  min="0"
                  value={ptRupees}
                  onChange={(e) => setPtRupees(e.target.value)}
                />
                <Input
                  id="sal-ot"
                  label="Overtime / Hr (INR)"
                  type="number"
                  min="0"
                  value={otHourlyRupees}
                  onChange={(e) => setOtHourlyRupees(e.target.value)}
                />
                <Input
                  id="sal-al"
                  label="Annual Leave Days"
                  type="number"
                  min="0"
                  value={annualLeave}
                  onChange={(e) => setAnnualLeave(e.target.value)}
                />
                <Input
                  id="sal-sl"
                  label="Sick Leave Days"
                  type="number"
                  min="0"
                  value={sickLeave}
                  onChange={(e) => setSickLeave(e.target.value)}
                />
                <Input
                  id="sal-cl"
                  label="Casual Leave Days"
                  type="number"
                  min="0"
                  value={casualLeave}
                  onChange={(e) => setCasualLeave(e.target.value)}
                />
                <div className="flex items-end">
                  <Button type="submit" className="w-full">
                    Save Employee
                  </Button>
                </div>
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      {editingProfileEmp && (
        <Card className="border-[#2563EB]/40">
          <CardHeader>
            <div className="flex items-center gap-3">
              <EmployeeAvatar
                photoUrl={editKycForm.employeePhotoUrl}
                name={editEmpName || editingProfileEmp.name}
              />
              <div>
                <CardTitle>
                  Corporate HR Dossier &amp; KYC Documents — {editingProfileEmp.employee_code} ({editingProfileEmp.name})
                </CardTitle>
                <div className="text-[11px] text-slate-500">
                  Update personal profile, qualification, residential address, Aadhaar, PAN, bank account &amp; scanned documents.
                </div>
              </div>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setEditingProfileEmp(null)}>
              Close
            </Button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveEmployeeProfile} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Input
                  id="edit-emp-name"
                  label="Full Name"
                  required
                  value={editEmpName}
                  onChange={(e) => setEditEmpName(e.target.value)}
                />
                <Input
                  id="edit-emp-designation"
                  label="Designation"
                  value={editKycForm.designation}
                  onChange={(e) => setEditKycForm({ ...editKycForm, designation: e.target.value })}
                />
                <Input
                  id="edit-emp-phone"
                  label="Primary Phone"
                  value={editKycForm.phone}
                  onChange={(e) => setEditKycForm({ ...editKycForm, phone: e.target.value })}
                />
              </div>
              <EmployeeCorporateProfileFields
                idPrefix="emp-edit"
                value={editKycForm}
                onChange={setEditKycForm}
                onUploadError={(msg) =>
                  pushToast({ title: 'Document upload error', description: msg, variant: 'error' })
                }
              />
              <div className="flex gap-2">
                <Button type="submit" size="sm">
                  Save Corporate KYC Profile
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setEditingProfileEmp(null)}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {editingRolesEmp && (
        <Card className="border-[#2563EB]/40">
          <CardHeader>
            <CardTitle>
              Update Roles &amp; Store — {editingRolesEmp.employee_code} ({editingRolesEmp.name})
            </CardTitle>
            <Button size="sm" variant="ghost" onClick={() => setEditingRolesEmp(null)}>
              Close
            </Button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveEmployeeRoles} className="space-y-3">
              <div>
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Assigned Roles
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {availableRoles.map((r) => {
                    const checked = editRoleIds.includes(r.id);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() =>
                          setEditRoleIds((prev) =>
                            prev.includes(r.id) ? prev.filter((id) => id !== r.id) : [...prev, r.id],
                          )
                        }
                        className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
                          checked
                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-[#E2E8F0] dark:border-slate-700'
                        }`}
                      >
                        {checked ? `✓ ${r.name}` : r.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="max-w-sm">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Primary Store / Location
                </label>
                <Select
                  value={editLocationId}
                  onChange={(e) => setEditLocationId(e.target.value)}
                >
                  {availableStores.map((st) => (
                    <option key={st.id} value={st.location_id}>
                      {st.code} · {st.locations?.name ?? 'Retail Store'}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex gap-2">
                <Button type="submit" size="sm">
                  Save Role Assignment
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setEditingRolesEmp(null)}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {passwordEmp && (
        <Card className="border-[#2563EB]/40">
          <CardHeader>
            <CardTitle>
              Set Portal Password — {passwordEmp.employee_code} ({passwordEmp.name})
            </CardTitle>
            <Button size="sm" variant="ghost" onClick={() => setPasswordEmp(null)}>
              Close
            </Button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSetEmployeePassword} className="flex flex-wrap items-end gap-3">
              <div className="w-80">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  New Password (minimum 12 characters)
                </label>
                <div className="relative">
                  <Input
                    required
                    minLength={12}
                    type={showNewEmpPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newEmpPassword}
                    onChange={(e) => setNewEmpPassword(e.target.value)}
                    placeholder="Enter strong password"
                    className="pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewEmpPassword((prev) => !prev)}
                    aria-label={showNewEmpPassword ? 'Hide new password' : 'Show new password'}
                    title={showNewEmpPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-2 p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showNewEmpPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <Button type="submit" size="sm">
                Save Password
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setPasswordEmp(null)}>
                Cancel
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Employee Directory</CardTitle>
          <Badge variant="neutral">{(employeesQuery.data ?? []).length} staff</Badge>
        </CardHeader>
        <CardContent>
          {employeesQuery.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : (
            <DataTable data={employeesQuery.data ?? []} columns={columns} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
