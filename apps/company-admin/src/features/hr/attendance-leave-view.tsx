'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { getFinancialYearBounds } from '@multi-store-retail-erp/utils';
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

interface EmployeeRow {
  id: string;
  employee_code: string;
  name: string;
}

interface AttendanceRow {
  id: string;
  employeeId: string;
  date: string;
  status: string;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  overtimeMinutes: number;
  remarks?: string | null;
}

interface LeaveRow {
  id: string;
  employeeId: string;
  leaveType: string;
  fromDate: string;
  toDate: string;
  daysCount: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
}

export function AttendanceLeaveView() {
  const { selection, user, pushToast } = useErp();
  const qc = useQueryClient();

  const today = new Date().toISOString().slice(0, 10);
  const currentMonth = today.slice(0, 7);
  const activeFy = getFinancialYearBounds(new Date(), 4);

  const employeesQuery = useQuery({
    queryKey: ['employees-list'],
    queryFn: () => apiFetch<EmployeeRow[]>('/employees'),
  });
  const attendanceQuery = useQuery({
    queryKey: ['hr-attendance', currentMonth],
    queryFn: () => apiFetch<AttendanceRow[]>(`/hr/attendance?month=${currentMonth}`),
  });
  const leavesQuery = useQuery({
    queryKey: ['hr-leaves', activeFy.fyStartYear],
    queryFn: () => apiFetch<LeaveRow[]>(`/hr/leaves?fyStartYear=${activeFy.fyStartYear}`),
  });
  const leaveBalancesQuery = useQuery({
    queryKey: ['hr-leave-balances', activeFy.fyStartYear],
    queryFn: () =>
      apiFetch<{
        balances: Array<{
          employeeId: string;
          used: { annual: number; sick: number; casual: number; unpaid: number };
          remaining: { annual: number; sick: number; casual: number };
        }>;
      }>(`/hr/leaves/fy-balances?fyStartYear=${activeFy.fyStartYear}`),
  });

  const empNameById = new Map(
    (employeesQuery.data ?? []).map((e) => [e.id, `${e.employee_code} · ${e.name}`]),
  );

  const [attEmpId, setAttEmpId] = useState('');
  const [attDate, setAttDate] = useState(today);
  const [attStatus, setAttStatus] = useState('present');
  const [checkIn, setCheckIn] = useState('09:30');
  const [checkOut, setCheckOut] = useState('18:30');
  const [otMins, setOtMins] = useState('0');

  const [leaveEmpId, setLeaveEmpId] = useState('');
  const [leaveType, setLeaveType] = useState<'annual' | 'sick' | 'casual' | 'unpaid'>('casual');
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [leaveReason, setLeaveReason] = useState('');

  async function markAttendance(e: React.FormEvent) {
    e.preventDefault();
    const targetEmp = attEmpId || employeesQuery.data?.[0]?.id || user?.employeeId;
    if (!targetEmp) return;
    try {
      await apiFetch('/hr/attendance', {
        method: 'POST',
        body: {
          employeeId: targetEmp,
          locationId: selection.locationId ?? undefined,
          date: attDate,
          status: attStatus,
          checkInTime: checkIn,
          checkOutTime: checkOut,
          overtimeMinutes: Number(otMins || 0),
        },
      });
      await qc.invalidateQueries({ queryKey: ['hr-attendance'] });
      pushToast({ title: 'Attendance recorded', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Attendance failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  async function submitLeave(e: React.FormEvent) {
    e.preventDefault();
    const targetEmp = leaveEmpId || employeesQuery.data?.[0]?.id || user?.employeeId;
    if (!targetEmp) return;
    try {
      await apiFetch('/hr/leaves', {
        method: 'POST',
        body: {
          employeeId: targetEmp,
          leaveType,
          fromDate,
          toDate,
          reason: leaveReason,
        },
      });
      setLeaveReason('');
      await qc.invalidateQueries({ queryKey: ['hr-leaves'] });
      pushToast({ title: 'Leave request submitted', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Leave request failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  async function decideLeave(id: string, decision: 'approved' | 'rejected') {
    try {
      await apiFetch(`/hr/leaves/${id}/decision`, { method: 'PATCH', body: { decision } });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['hr-leaves'] }),
        qc.invalidateQueries({ queryKey: ['hr-leave-balances'] }),
        qc.invalidateQueries({ queryKey: ['hr-attendance'] }),
      ]);
      pushToast({ title: `Leave ${decision}`, variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Decision failed', description: err instanceof Error ? err.message : 'Error', variant: 'error' });
    }
  }

  const attColumns: ColumnDef<AttendanceRow, unknown>[] = [
    { accessorKey: 'date', header: 'Date' },
    { id: 'emp', header: 'Employee', cell: ({ row }) => empNameById.get(row.original.employeeId) ?? row.original.employeeId.slice(0, 8) },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <Badge
          variant={
            row.original.status === 'present' || row.original.status === 'paid_leave'
              ? 'success'
              : row.original.status === 'absent' || row.original.status === 'unpaid_leave'
                ? 'error'
                : 'warning'
          }
        >
          {row.original.status.replace('_', ' ')}
        </Badge>
      ),
    },
    { id: 'shift', header: 'Shift', cell: ({ row }) => `${row.original.checkInTime ?? '—'} – ${row.original.checkOutTime ?? '—'}` },
    { accessorKey: 'overtimeMinutes', header: 'OT (min)' },
  ];

  const leaveColumns: ColumnDef<LeaveRow, unknown>[] = [
    { id: 'emp', header: 'Employee', cell: ({ row }) => empNameById.get(row.original.employeeId) ?? row.original.employeeId.slice(0, 8) },
    { accessorKey: 'leaveType', header: 'Type' },
    { id: 'dates', header: 'Dates', cell: ({ row }) => `${row.original.fromDate} → ${row.original.toDate} (${row.original.daysCount}d)` },
    { accessorKey: 'reason', header: 'Reason' },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={row.original.status === 'approved' ? 'success' : row.original.status === 'rejected' ? 'error' : 'warning'}>
          {row.original.status}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: 'Action',
      cell: ({ row }) =>
        row.original.status === 'pending' ? (
          <div className="flex gap-1.5">
            <Button size="sm" onClick={() => void decideLeave(row.original.id, 'approved')}>
              Approve
            </Button>
            <Button size="sm" variant="danger" onClick={() => void decideLeave(row.original.id, 'rejected')}>
              Reject
            </Button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">Processed</span>
        ),
    },
  ];

  if (attendanceQuery.isLoading || leavesQuery.isLoading) return <LoadingSkeleton rows={5} />;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Mark Daily Attendance</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={markAttendance} className="grid grid-cols-2 md:grid-cols-3 gap-3 items-end">
              <Select
                label="Employee"
                aria-label="Attendance employee"
                value={attEmpId || employeesQuery.data?.[0]?.id || ''}
                onChange={(e) => setAttEmpId(e.target.value)}
                containerClassName="col-span-2"
              >
                {(employeesQuery.data ?? []).map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.employee_code} · {emp.name}
                  </option>
                ))}
              </Select>
              <Input label="Work Date" type="date" required value={attDate} onChange={(e) => setAttDate(e.target.value)} />
              <Select label="Attendance Status" aria-label="Attendance status" value={attStatus} onChange={(e) => setAttStatus(e.target.value)}>
                <option value="present">Present</option>
                <option value="half_day">Half Day</option>
                <option value="absent">Absent (LOP)</option>
                <option value="paid_leave">Paid Leave</option>
                <option value="unpaid_leave">Unpaid Leave</option>
                <option value="holiday">Holiday</option>
                <option value="weekly_off">Weekly Off</option>
              </Select>
              <Input label="Check-In" placeholder="09:30" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
              <Input label="Check-Out" placeholder="18:30" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} />
              <Input label="Overtime (mins)" type="number" min="0" placeholder="0" value={otMins} onChange={(e) => setOtMins(e.target.value)} />
              <Button type="submit" className="col-span-2">Save Attendance</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Leave Request</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={submitLeave} className="grid grid-cols-2 gap-3 items-end">
              <Select
                label="Employee"
                aria-label="Leave employee"
                value={leaveEmpId || employeesQuery.data?.[0]?.id || ''}
                onChange={(e) => setLeaveEmpId(e.target.value)}
              >
                {(employeesQuery.data ?? []).map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.employee_code} · {emp.name}
                  </option>
                ))}
              </Select>
              <Select label="Leave Type" aria-label="Leave type" value={leaveType} onChange={(e) => setLeaveType(e.target.value as 'annual' | 'sick' | 'casual' | 'unpaid')}>
                <option value="casual">Casual Leave (Paid)</option>
                <option value="sick">Sick Leave (Paid)</option>
                <option value="annual">Annual Leave (Paid)</option>
                <option value="unpaid">Unpaid Leave (LOP)</option>
              </Select>
              <Input label="From Date" type="date" required value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
              <Input label="To Date" type="date" required value={toDate} onChange={(e) => setToDate(e.target.value)} />
              <Input label="Leave Reason" required placeholder="Reason for leave" value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} containerClassName="col-span-2" />
              <Button type="submit" className="col-span-2">Submit Leave Request</Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Leave Balances ({activeFy.label} · Apr–Mar)</CardTitle>
          <Badge variant="primary">
            {activeFy.startDate} to {activeFy.endDate}
          </Badge>
        </CardHeader>
        <CardContent>
          {(leaveBalancesQuery.data?.balances ?? []).length === 0 ? (
            <div className="text-xs text-slate-500">
              Configure employee salary structures to track Apr–Mar leave quotas.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              {(leaveBalancesQuery.data?.balances ?? []).map((b) => (
                <div
                  key={b.employeeId}
                  className="rounded-lg border border-[#E2E8F0] dark:border-slate-800 p-3 bg-slate-50/50 dark:bg-slate-900/40"
                >
                  <div className="font-semibold text-[#0F172A] dark:text-slate-100 mb-1.5">
                    {empNameById.get(b.employeeId) ?? b.employeeId.slice(0, 8)}
                  </div>
                  <div className="grid grid-cols-3 gap-2 tabular-nums">
                    <div>
                      <span className="text-slate-500 block">Annual</span>
                      <strong>{b.remaining.annual}</strong> left ({b.used.annual} used)
                    </div>
                    <div>
                      <span className="text-slate-500 block">Sick</span>
                      <strong>{b.remaining.sick}</strong> left ({b.used.sick} used)
                    </div>
                    <div>
                      <span className="text-slate-500 block">Casual</span>
                      <strong>{b.remaining.casual}</strong> left ({b.used.casual} used)
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Leave Requests Queue ({activeFy.label})</CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable data={leavesQuery.data ?? []} columns={leaveColumns} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Monthly Attendance Log ({currentMonth})</CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable data={attendanceQuery.data ?? []} columns={attColumns} />
        </CardContent>
      </Card>
    </div>
  );
}
