import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  calculateMonthlySalary,
  type AttendanceRecordInput,
  type AttendanceStatus,
  type LeaveType,
  type MonthlyPayrollCalculation,
  type SalaryStructureInput,
} from '@multi-store-retail-erp/payroll-engine';
import { isCompanyWideRole } from '@multi-store-retail-erp/rbac';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { getFinancialYearBounds, isDateInFinancialYear } from '@multi-store-retail-erp/utils';
import {
  AdvanceRequestSchema,
  AttendanceMarkSchema,
  LeaveRequestSchema,
  PayrollRunSchema,
  SalaryStructureSchema,
} from '@multi-store-retail-erp/validation';
import { z } from 'zod';
import { AppCacheService } from '../../common/app-cache.service';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

interface StoredAttendance extends AttendanceRecordInput {
  id: string;
  employeeId: string;
  locationId?: string | null;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  remarks?: string | null;
  updatedAt: string;
}

interface StoredLeaveRequest {
  id: string;
  employeeId: string;
  leaveType: LeaveType;
  fromDate: string;
  toDate: string;
  daysCount: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  decidedByEmployeeId?: string | null;
  createdAt: string;
}

interface StoredAdvance {
  id: string;
  employeeId: string;
  amountMinor: number;
  recoveredMinor: number;
  monthlyInstallmentMinor: number;
  reason: string;
  status: 'pending' | 'approved' | 'disbursed' | 'recovered' | 'rejected';
  decidedByEmployeeId?: string | null;
  createdAt: string;
}

interface StoredPayslip {
  id: string;
  payrollRunId: string;
  payslipNo: string;
  financialYear?: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  designation?: string | null;
  year: number;
  month: number;
  calculation: MonthlyPayrollCalculation;
  status: 'draft' | 'approved' | 'paid';
  createdAt: string;
}

interface StoredPayrollRun {
  id: string;
  financialYear?: string;
  year: number;
  month: number;
  status: 'draft' | 'approved' | 'paid';
  totalGrossMinor: number;
  totalNetMinor: number;
  employeeCount: number;
  createdAt: string;
  approvedAt?: string | null;
}

const DecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
});

function enumerateDates(fromDate: string, toDate: string): string[] {
  const start = new Date(`${fromDate}T00:00:00Z`);
  const end = new Date(`${toDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    throw new BadRequestException('Invalid leave date range');
  }
  const days: string[] = [];
  const cursor = new Date(start);
  while (cursor <= end && days.length < 62) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

@ApiTags('HR, Attendance, Leave & Payroll')
@ApiBearerAuth()
@Controller('hr')
export class HrController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly cache: AppCacheService,
  ) {}

  private async readBucket<T>(tid: string, key: string, fallback: T): Promise<T> {
    return this.cache.getOrLoad(`hr:bucket:${tid}:${key}`, 20_000, async () => {
      const { data } = await this.supabaseService.admin
        .from('settings')
        .select('value')
        .eq('tenant_id', tid)
        .eq('key', key)
        .maybeSingle();
      return (data?.value as T) ?? fallback;
    });
  }

  private async writeBucket(tid: string, key: string, value: unknown): Promise<void> {
    await this.supabaseService.admin
      .from('settings')
      .upsert({ tenant_id: tid, key, value }, { onConflict: 'tenant_id,key' });
    this.cache.invalidate(`hr:bucket:${tid}:${key}`);
  }

  @Get('salary-structures')
  @RequirePermissions('company.employees:view', 'hr.payroll:view')
  @ApiOperation({ summary: 'List employee salary structures and leave quotas' })
  async listSalaryStructures(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    const map = await this.readBucket<Record<string, SalaryStructureInput>>(
      tid,
      'hr.salary_structures',
      {},
    );
    const isAdminOrPayroll =
      isCompanyWideRole(user) ||
      user.permissions.includes('hr.payroll:create') ||
      user.permissions.includes('company.employees:view');
    const items = Object.values(map);
    return isAdminOrPayroll ? items : items.filter((i) => i.employeeId === user.employeeId);
  }

  @Post('salary-structures')
  @RequirePermissions('company.employees:edit', 'hr.payroll:create')
  @ApiOperation({ summary: 'Create or update salary structure and leave quota for an employee' })
  async upsertSalaryStructure(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(SalaryStructureSchema)) body: z.infer<typeof SalaryStructureSchema>,
  ) {
    const tid = resolveTenantId(user);
    const map = await this.readBucket<Record<string, SalaryStructureInput>>(
      tid,
      'hr.salary_structures',
      {},
    );
    map[body.employeeId] = body;
    await this.writeBucket(tid, 'hr.salary_structures', map);

    await this.supabaseService.admin.from('employee_logs').insert({
      tenant_id: tid,
      employee_id: user.employeeId,
      action: 'hr:salary_structure:upsert',
      details: { targetEmployeeId: body.employeeId, basicMinor: body.basicMinor },
    });

    return body;
  }

  @Get('attendance')
  @RequirePermissions('hr.attendance:view', 'company.employees:view')
  @ApiOperation({ summary: 'List employee attendance logs (filterable by YYYY-MM month or employeeId)' })
  async listAttendance(
    @CurrentUser() user: AuthenticatedContext,
    @Query('month') month?: string,
    @Query('employeeId') employeeId?: string,
  ) {
    const tid = resolveTenantId(user);
    const bucket = await this.readBucket<{ items: StoredAttendance[] }>(tid, 'hr.attendance', {
      items: [],
    });
    const canViewAll =
      isCompanyWideRole(user) ||
      user.permissions.includes('hr.attendance:approve') ||
      user.permissions.includes('hr.payroll:create');

    return bucket.items.filter((row) => {
      if (!canViewAll && row.employeeId !== user.employeeId) return false;
      if (employeeId && row.employeeId !== employeeId) return false;
      if (month && !row.date.startsWith(month)) return false;
      return true;
    });
  }

  @Post('attendance')
  @RequirePermissions('hr.attendance:create', 'company.employees:edit')
  @ApiOperation({ summary: 'Mark or update daily attendance for an employee' })
  async markAttendance(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(AttendanceMarkSchema)) body: z.infer<typeof AttendanceMarkSchema>,
  ) {
    const tid = resolveTenantId(user);
    const bucket = await this.readBucket<{ items: StoredAttendance[] }>(tid, 'hr.attendance', {
      items: [],
    });

    const filtered = bucket.items.filter(
      (i) => !(i.employeeId === body.employeeId && i.date === body.date),
    );
    const entry: StoredAttendance = {
      id: `att-${body.employeeId.slice(0, 8)}-${body.date}`,
      employeeId: body.employeeId,
      locationId: body.locationId ?? user.locationIds[0] ?? null,
      date: body.date,
      status: body.status as AttendanceStatus,
      checkInTime: body.checkInTime ?? null,
      checkOutTime: body.checkOutTime ?? null,
      overtimeMinutes: body.overtimeMinutes ?? 0,
      remarks: body.remarks ?? null,
      updatedAt: new Date().toISOString(),
    };
    const next = [entry, ...filtered];
    await this.writeBucket(tid, 'hr.attendance', { items: next });
    return entry;
  }

  @Get('leaves')
  @RequirePermissions('hr.leave:view', 'company.employees:view')
  @ApiOperation({ summary: 'List leave requests (optionally filtered by April–March fyStartYear)' })
  async listLeaves(
    @CurrentUser() user: AuthenticatedContext,
    @Query('fyStartYear') fyStartYear?: string,
  ) {
    const tid = resolveTenantId(user);
    const bucket = await this.readBucket<{ items: StoredLeaveRequest[] }>(tid, 'hr.leave_requests', {
      items: [],
    });
    const canViewAll =
      isCompanyWideRole(user) ||
      user.permissions.includes('hr.leave:approve') ||
      user.permissions.includes('hr.payroll:create');

    const scoped = canViewAll
      ? bucket.items
      : bucket.items.filter((l) => l.employeeId === user.employeeId);

    if (fyStartYear && /^\d{4}$/.test(fyStartYear)) {
      const targetFy = Number(fyStartYear);
      return scoped.filter((l) => isDateInFinancialYear(l.fromDate, targetFy, 4));
    }
    return scoped;
  }

  @Get('leaves/fy-balances')
  @RequirePermissions('hr.leave:view', 'company.employees:view')
  @ApiOperation({ summary: 'Get employee leave quotas and Apr–Mar Financial Year leave balances' })
  async leaveBalances(
    @CurrentUser() user: AuthenticatedContext,
    @Query('fyStartYear') fyStartYear?: string,
  ) {
    const tid = resolveTenantId(user);
    const fy =
      fyStartYear && /^\d{4}$/.test(fyStartYear)
        ? getFinancialYearBounds(Number(fyStartYear), 4)
        : getFinancialYearBounds(new Date(), 4);

    const [structures, leaveBucket] = await Promise.all([
      this.readBucket<Record<string, SalaryStructureInput>>(tid, 'hr.salary_structures', {}),
      this.readBucket<{ items: StoredLeaveRequest[] }>(tid, 'hr.leave_requests', { items: [] }),
    ]);

    const approvedInFy = leaveBucket.items.filter(
      (l) => l.status === 'approved' && isDateInFinancialYear(l.fromDate, fy.fyStartYear, 4),
    );
    const canViewAll =
      isCompanyWideRole(user) ||
      user.permissions.includes('hr.leave:approve') ||
      user.permissions.includes('hr.payroll:create');

    const targetIds = canViewAll ? Object.keys(structures) : [user.employeeId].filter((id) => Boolean(structures[id]));
    return {
      financialYear: fy,
      balances: targetIds.map((empId) => {
        const s = structures[empId];
        const used = { annual: 0, sick: 0, casual: 0, unpaid: 0 };
        for (const l of approvedInFy) {
          if (l.employeeId === empId) {
            used[l.leaveType] += l.daysCount;
          }
        }
        const annualQuota = s?.annualLeaveQuota ?? 12;
        const sickQuota = s?.sickLeaveQuota ?? 6;
        const casualQuota = s?.casualLeaveQuota ?? 6;
        return {
          employeeId: empId,
          used,
          remaining: {
            annual: Math.max(0, annualQuota - used.annual),
            sick: Math.max(0, sickQuota - used.sick),
            casual: Math.max(0, casualQuota - used.casual),
          },
        };
      }),
    };
  }

  @Post('leaves')
  @RequirePermissions('hr.leave:create')
  @ApiOperation({ summary: 'Submit a leave request' })
  async createLeave(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(LeaveRequestSchema)) body: z.infer<typeof LeaveRequestSchema>,
  ) {
    const tid = resolveTenantId(user);
    const targetEmpId = body.employeeId ?? user.employeeId;
    if (
      targetEmpId !== user.employeeId &&
      !isCompanyWideRole(user) &&
      !user.permissions.includes('hr.leave:approve')
    ) {
      throw new ForbiddenException('Cannot submit leave request on behalf of another employee');
    }

    const days = enumerateDates(body.fromDate, body.toDate);
    const bucket = await this.readBucket<{ items: StoredLeaveRequest[] }>(tid, 'hr.leave_requests', {
      items: [],
    });

    const created: StoredLeaveRequest = {
      id: crypto.randomUUID(),
      employeeId: targetEmpId,
      leaveType: body.leaveType,
      fromDate: body.fromDate,
      toDate: body.toDate,
      daysCount: days.length,
      reason: body.reason,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    await this.writeBucket(tid, 'hr.leave_requests', { items: [created, ...bucket.items] });
    return created;
  }

  @Patch('leaves/:id/decision')
  @RequirePermissions('hr.leave:approve', 'hr.leave:reject')
  @ApiOperation({ summary: 'Approve or reject leave request and sync attendance entries' })
  async decideLeave(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(DecisionSchema)) body: z.infer<typeof DecisionSchema>,
  ) {
    const tid = resolveTenantId(user);
    const bucket = await this.readBucket<{ items: StoredLeaveRequest[] }>(tid, 'hr.leave_requests', {
      items: [],
    });
    const idx = bucket.items.findIndex((l) => l.id === id);
    if (idx === -1) throw new NotFoundException('Leave request not found');
    const target = bucket.items[idx];
    if (target.status !== 'pending') {
      throw new ConflictException(`Leave request already ${target.status}`);
    }

    const updated: StoredLeaveRequest = {
      ...target,
      status: body.decision,
      decidedByEmployeeId: user.employeeId,
    };
    bucket.items[idx] = updated;
    await this.writeBucket(tid, 'hr.leave_requests', bucket);

    if (body.decision === 'approved') {
      const attBucket = await this.readBucket<{ items: StoredAttendance[] }>(tid, 'hr.attendance', {
        items: [],
      });
      const leaveDates = enumerateDates(target.fromDate, target.toDate);
      const status: AttendanceStatus = target.leaveType === 'unpaid' ? 'unpaid_leave' : 'paid_leave';
      let items = attBucket.items.filter(
        (a) => !(a.employeeId === target.employeeId && leaveDates.includes(a.date)),
      );
      const added: StoredAttendance[] = leaveDates.map((d) => ({
        id: `att-${target.employeeId.slice(0, 8)}-${d}`,
        employeeId: target.employeeId,
        date: d,
        status,
        overtimeMinutes: 0,
        remarks: `Approved ${target.leaveType} leave`,
        updatedAt: new Date().toISOString(),
      }));
      items = [...added, ...items];
      await this.writeBucket(tid, 'hr.attendance', { items });
    }

    return updated;
  }

  @Get('advances')
  @RequirePermissions('hr.advances:view', 'company.employees:view')
  @ApiOperation({ summary: 'List employee salary advance requests and recovery balances' })
  async listAdvances(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    const bucket = await this.readBucket<{ items: StoredAdvance[] }>(tid, 'hr.advances', {
      items: [],
    });
    const canViewAll =
      isCompanyWideRole(user) ||
      user.permissions.includes('hr.advances:approve') ||
      user.permissions.includes('hr.payroll:create');
    return canViewAll ? bucket.items : bucket.items.filter((a) => a.employeeId === user.employeeId);
  }

  @Post('advances')
  @RequirePermissions('hr.advances:create')
  @ApiOperation({ summary: 'Submit a salary advance request' })
  async createAdvance(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(AdvanceRequestSchema)) body: z.infer<typeof AdvanceRequestSchema>,
  ) {
    const tid = resolveTenantId(user);
    const targetEmpId = body.employeeId ?? user.employeeId;
    if (
      targetEmpId !== user.employeeId &&
      !isCompanyWideRole(user) &&
      !user.permissions.includes('hr.advances:approve')
    ) {
      throw new ForbiddenException('Cannot submit advance request on behalf of another employee');
    }
    const bucket = await this.readBucket<{ items: StoredAdvance[] }>(tid, 'hr.advances', {
      items: [],
    });
    const created: StoredAdvance = {
      id: crypto.randomUUID(),
      employeeId: targetEmpId,
      amountMinor: body.amountMinor,
      recoveredMinor: 0,
      monthlyInstallmentMinor:
        body.monthlyInstallmentMinor > 0 ? body.monthlyInstallmentMinor : body.amountMinor,
      reason: body.reason,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    await this.writeBucket(tid, 'hr.advances', { items: [created, ...bucket.items] });
    return created;
  }

  @Patch('advances/:id/decision')
  @RequirePermissions('hr.advances:approve', 'hr.advances:reject')
  @ApiOperation({ summary: 'Approve or reject an employee salary advance request' })
  async decideAdvance(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(DecisionSchema)) body: z.infer<typeof DecisionSchema>,
  ) {
    const tid = resolveTenantId(user);
    const bucket = await this.readBucket<{ items: StoredAdvance[] }>(tid, 'hr.advances', {
      items: [],
    });
    const idx = bucket.items.findIndex((a) => a.id === id);
    if (idx === -1) throw new NotFoundException('Advance request not found');
    const target = bucket.items[idx];
    if (target.status !== 'pending') {
      throw new ConflictException(`Advance request already ${target.status}`);
    }
    const updated: StoredAdvance = {
      ...target,
      status: body.decision === 'approved' ? 'approved' : 'rejected',
      decidedByEmployeeId: user.employeeId,
    };
    bucket.items[idx] = updated;
    await this.writeBucket(tid, 'hr.advances', bucket);
    return updated;
  }

  @Post('payroll/calculate')
  @RequirePermissions('hr.payroll:view', 'hr.payroll:create')
  @ApiOperation({ summary: 'Preview attendance-adjusted monthly salary calculations and advance deductions' })
  async previewPayroll(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(PayrollRunSchema)) body: z.infer<typeof PayrollRunSchema>,
  ) {
    const tid = resolveTenantId(user);
    const monthPrefix = `${body.year}-${String(body.month).padStart(2, '0')}`;
    const [employeesRes, structures, attBucket, advBucket] = await Promise.all([
      this.supabaseService.admin
        .from('employees')
        .select('id, employee_code, name, active')
        .eq('tenant_id', tid)
        .eq('active', true),
      this.readBucket<Record<string, SalaryStructureInput>>(tid, 'hr.salary_structures', {}),
      this.readBucket<{ items: StoredAttendance[] }>(tid, 'hr.attendance', { items: [] }),
      this.readBucket<{ items: StoredAdvance[] }>(tid, 'hr.advances', { items: [] }),
    ]);
    const employees = unwrapSupabase(employeesRes, 'Fetch employees for payroll');
    const targetEmployees = body.employeeIds?.length
      ? employees.filter((e) => body.employeeIds?.includes(e.id as string))
      : employees;

    const previews = targetEmployees
      .filter((e) => Boolean(structures[e.id as string]))
      .map((e) => {
        const empId = e.id as string;
        const structure = structures[empId];
        const empAttendance = attBucket.items.filter(
          (a) => a.employeeId === empId && a.date.startsWith(monthPrefix),
        );
        const empAdvances = advBucket.items
          .filter(
            (a) =>
              a.employeeId === empId &&
              (a.status === 'approved' || a.status === 'disbursed') &&
              a.amountMinor > a.recoveredMinor,
          )
          .map((a) => ({
            advanceId: a.id,
            outstandingMinor: a.amountMinor - a.recoveredMinor,
            monthlyInstallmentMinor: a.monthlyInstallmentMinor,
          }));

        const calc = calculateMonthlySalary({
          year: body.year,
          month: body.month,
          structure,
          attendance: empAttendance,
          approvedAdvances: empAdvances,
        });

        return {
          employeeId: empId,
          employeeCode: e.employee_code as string,
          employeeName: e.name as string,
          calculation: calc,
        };
      });

    return {
      year: body.year,
      month: body.month,
      items: previews,
      totalGrossMinor: previews.reduce((s, p) => s + p.calculation.earnedGrossMinor, 0),
      totalNetMinor: previews.reduce((s, p) => s + p.calculation.netPayMinor, 0),
    };
  }

  @Post('payroll/run')
  @RequirePermissions('hr.payroll:create')
  @ApiOperation({ summary: 'Generate monthly payroll run and payslips' })
  async runPayroll(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(PayrollRunSchema)) body: z.infer<typeof PayrollRunSchema>,
  ) {
    const tid = resolveTenantId(user);
    const runsBucket = await this.readBucket<{ items: StoredPayrollRun[] }>(tid, 'hr.payroll_runs', {
      items: [],
    });
    const existing = runsBucket.items.find(
      (r) => r.year === body.year && r.month === body.month && r.status !== 'draft',
    );
    if (existing) {
      throw new ConflictException(`Payroll for ${body.year}-${body.month} is already ${existing.status}`);
    }

    const preview = await this.previewPayroll(user, body);
    if (preview.items.length === 0) {
      throw new BadRequestException(
        'No active employees have a configured salary structure for payroll calculation',
      );
    }

    const fy = getFinancialYearBounds(new Date(Date.UTC(body.year, body.month - 1, 1)), 4);
    const runId = crypto.randomUUID();
    const run: StoredPayrollRun = {
      id: runId,
      financialYear: fy.label,
      year: body.year,
      month: body.month,
      status: 'draft',
      totalGrossMinor: preview.totalGrossMinor,
      totalNetMinor: preview.totalNetMinor,
      employeeCount: preview.items.length,
      createdAt: new Date().toISOString(),
    };

    const payslipsBucket = await this.readBucket<{ items: StoredPayslip[] }>(tid, 'hr.payslips', {
      items: [],
    });
    const nextSlips: StoredPayslip[] = preview.items.map((item, idx) => ({
      id: crypto.randomUUID(),
      payrollRunId: runId,
      payslipNo: `PAY/${fy.shortLabel}/${String(body.month).padStart(2, '0')}-${String(idx + 1).padStart(3, '0')}`,
      financialYear: fy.label,
      employeeId: item.employeeId,
      employeeCode: item.employeeCode,
      employeeName: item.employeeName,
      year: body.year,
      month: body.month,
      calculation: item.calculation,
      status: 'draft',
      createdAt: new Date().toISOString(),
    }));

    await Promise.all([
      this.writeBucket(tid, 'hr.payroll_runs', {
        items: [run, ...runsBucket.items.filter((r) => !(r.year === body.year && r.month === body.month))],
      }),
      this.writeBucket(tid, 'hr.payslips', {
        items: [
          ...nextSlips,
          ...payslipsBucket.items.filter((p) => !(p.year === body.year && p.month === body.month)),
        ],
      }),
    ]);

    return { run, payslips: nextSlips };
  }

  @Patch('payroll/:id/approve')
  @RequirePermissions('hr.payroll:approve')
  @ApiOperation({ summary: 'Approve monthly payroll run and apply salary advance recoveries' })
  async approvePayroll(@CurrentUser() user: AuthenticatedContext, @Param('id') runId: string) {
    const tid = resolveTenantId(user);
    const [runsBucket, payslipsBucket, advBucket] = await Promise.all([
      this.readBucket<{ items: StoredPayrollRun[] }>(tid, 'hr.payroll_runs', { items: [] }),
      this.readBucket<{ items: StoredPayslip[] }>(tid, 'hr.payslips', { items: [] }),
      this.readBucket<{ items: StoredAdvance[] }>(tid, 'hr.advances', { items: [] }),
    ]);

    const runIdx = runsBucket.items.findIndex((r) => r.id === runId);
    if (runIdx === -1) throw new NotFoundException('Payroll run not found');
    const run = runsBucket.items[runIdx];
    if (run.status === 'approved' || run.status === 'paid') {
      throw new ConflictException(`Payroll run already ${run.status}`);
    }

    runsBucket.items[runIdx] = {
      ...run,
      status: 'approved',
      approvedAt: new Date().toISOString(),
    };

    const runSlips = payslipsBucket.items.filter((s) => s.payrollRunId === runId);
    for (const slip of runSlips) {
      slip.status = 'approved';
      for (const rec of slip.calculation.advanceRecoveries) {
        const adv = advBucket.items.find((a) => a.id === rec.advanceId);
        if (adv) {
          adv.recoveredMinor = Math.min(adv.amountMinor, adv.recoveredMinor + rec.recoveredMinor);
          if (adv.recoveredMinor >= adv.amountMinor) {
            adv.status = 'recovered';
          }
        }
      }
    }

    await Promise.all([
      this.writeBucket(tid, 'hr.payroll_runs', runsBucket),
      this.writeBucket(tid, 'hr.payslips', payslipsBucket),
      this.writeBucket(tid, 'hr.advances', advBucket),
    ]);

    return runsBucket.items[runIdx];
  }

  @Get('payroll')
  @RequirePermissions('hr.payroll:view')
  @ApiOperation({ summary: 'List payroll runs and payslips' })
  async listPayroll(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    const [runsBucket, payslipsBucket] = await Promise.all([
      this.readBucket<{ items: StoredPayrollRun[] }>(tid, 'hr.payroll_runs', { items: [] }),
      this.readBucket<{ items: StoredPayslip[] }>(tid, 'hr.payslips', { items: [] }),
    ]);
    const canViewAll =
      isCompanyWideRole(user) ||
      user.permissions.includes('hr.payroll:create') ||
      user.permissions.includes('hr.payroll:approve');

    return {
      runs: runsBucket.items,
      payslips: canViewAll
        ? payslipsBucket.items
        : payslipsBucket.items.filter((s) => s.employeeId === user.employeeId),
    };
  }
}

@Module({ controllers: [HrController] })
export class HrModule {}
