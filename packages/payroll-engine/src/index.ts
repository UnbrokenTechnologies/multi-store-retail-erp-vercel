import {
  assertSafeIntegerMinor,
  formatInrFromMinor,
  getFinancialYearBounds,
} from '@multi-store-retail-erp/utils';

export type AttendanceStatus =
  | 'present'
  | 'half_day'
  | 'absent'
  | 'paid_leave'
  | 'unpaid_leave'
  | 'holiday'
  | 'weekly_off';

export type LeaveType = 'annual' | 'sick' | 'casual' | 'unpaid';

export interface SalaryStructureInput {
  employeeId: string;
  basicMinor: number;
  hraMinor: number;
  daMinor?: number;
  specialAllowanceMinor?: number;
  conveyanceMinor?: number;
  pfDeductionMinor?: number;
  esiDeductionMinor?: number;
  professionalTaxMinor?: number;
  tdsDeductionMinor?: number;
  overtimeHourlyRateMinor?: number;
  workingDaysBasis?: 'calendar_days' | 'fixed_26' | 'fixed_30';
  annualLeaveQuota?: number;
  sickLeaveQuota?: number;
  casualLeaveQuota?: number;
}

export interface AttendanceRecordInput {
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  overtimeMinutes?: number;
}

export interface AdvanceRecoveryItem {
  advanceId: string;
  outstandingMinor: number;
  monthlyInstallmentMinor: number;
}

export interface MonthlyPayrollCalculation {
  employeeId: string;
  year: number;
  month: number;
  financialYear: string;
  basisDays: number;
  presentDays: number;
  halfDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  absentDays: number;
  holidayDays: number;
  payableDays: number;
  overtimeMinutes: number;
  baseGrossMonthlyMinor: number;
  earnedBasicMinor: number;
  earnedHraMinor: number;
  earnedAllowancesMinor: number;
  overtimePayMinor: number;
  earnedGrossMinor: number;
  pfDeductionMinor: number;
  esiDeductionMinor: number;
  professionalTaxMinor: number;
  tdsDeductionMinor: number;
  statutoryDeductionsMinor: number;
  advanceRecoveryMinor: number;
  advanceRecoveries: Array<{ advanceId: string; recoveredMinor: number }>;
  totalDeductionsMinor: number;
  netPayMinor: number;
}

export function getDaysInMonth(year: number, month: number): number {
  if (month < 1 || month > 12) throw new Error('Month must be between 1 and 12');
  return new Date(year, month, 0).getDate();
}

export function calculateMonthlySalary(params: {
  year: number;
  month: number;
  structure: SalaryStructureInput;
  attendance: AttendanceRecordInput[];
  approvedAdvances?: AdvanceRecoveryItem[];
}): MonthlyPayrollCalculation {
  const { year, month, structure, attendance } = params;
  const calendarDays = getDaysInMonth(year, month);
  const basisDays =
    structure.workingDaysBasis === 'fixed_26'
      ? 26
      : structure.workingDaysBasis === 'fixed_30'
        ? 30
        : calendarDays;

  const basic = assertSafeIntegerMinor(structure.basicMinor, 'basicMinor');
  const hra = assertSafeIntegerMinor(structure.hraMinor, 'hraMinor');
  const da = assertSafeIntegerMinor(structure.daMinor ?? 0, 'daMinor');
  const special = assertSafeIntegerMinor(
    structure.specialAllowanceMinor ?? 0,
    'specialAllowanceMinor',
  );
  const conveyance = assertSafeIntegerMinor(structure.conveyanceMinor ?? 0, 'conveyanceMinor');
  const allowances = da + special + conveyance;
  const baseGrossMonthlyMinor = basic + hra + allowances;

  let presentDays = 0;
  let halfDays = 0;
  let paidLeaveDays = 0;
  let unpaidLeaveDays = 0;
  let absentDays = 0;
  let holidayDays = 0;
  let overtimeMinutes = 0;

  for (const row of attendance) {
    overtimeMinutes += Math.max(0, Math.round(row.overtimeMinutes ?? 0));
    switch (row.status) {
      case 'present':
        presentDays += 1;
        break;
      case 'half_day':
        halfDays += 1;
        break;
      case 'paid_leave':
        paidLeaveDays += 1;
        break;
      case 'unpaid_leave':
        unpaidLeaveDays += 1;
        break;
      case 'absent':
        absentDays += 1;
        break;
      case 'holiday':
      case 'weekly_off':
        holidayDays += 1;
        break;
    }
  }

  const lossOfPayDays = absentDays + unpaidLeaveDays + halfDays * 0.5;
  const payableDays = Math.max(0, Number((basisDays - lossOfPayDays).toFixed(2)));
  const ratio = basisDays > 0 ? Math.min(1, payableDays / basisDays) : 0;

  const earnedBasicMinor = Math.round(basic * ratio);
  const earnedHraMinor = Math.round(hra * ratio);
  const earnedAllowancesMinor = Math.round(allowances * ratio);

  const otHourly = assertSafeIntegerMinor(
    structure.overtimeHourlyRateMinor ?? 0,
    'overtimeHourlyRateMinor',
  );
  const overtimePayMinor = Math.round((overtimeMinutes * otHourly) / 60);
  const earnedGrossMinor = earnedBasicMinor + earnedHraMinor + earnedAllowancesMinor + overtimePayMinor;

  const pfDeductionMinor =
    payableDays > 0 ? assertSafeIntegerMinor(structure.pfDeductionMinor ?? 0, 'pfDeductionMinor') : 0;
  const esiDeductionMinor =
    payableDays > 0
      ? assertSafeIntegerMinor(structure.esiDeductionMinor ?? 0, 'esiDeductionMinor')
      : 0;
  const professionalTaxMinor =
    payableDays > 0
      ? assertSafeIntegerMinor(structure.professionalTaxMinor ?? 0, 'professionalTaxMinor')
      : 0;
  const tdsDeductionMinor =
    payableDays > 0
      ? assertSafeIntegerMinor(structure.tdsDeductionMinor ?? 0, 'tdsDeductionMinor')
      : 0;

  const statutoryDeductionsMinor =
    pfDeductionMinor + esiDeductionMinor + professionalTaxMinor + tdsDeductionMinor;

  let remainingPayBeforeAdvance = Math.max(0, earnedGrossMinor - statutoryDeductionsMinor);
  let advanceRecoveryMinor = 0;
  const advanceRecoveries: Array<{ advanceId: string; recoveredMinor: number }> = [];

  for (const adv of params.approvedAdvances ?? []) {
    if (remainingPayBeforeAdvance <= 0) break;
    if (adv.outstandingMinor <= 0) continue;
    const planned =
      adv.monthlyInstallmentMinor > 0
        ? Math.min(adv.outstandingMinor, adv.monthlyInstallmentMinor)
        : adv.outstandingMinor;
    const recoveredMinor = Math.min(remainingPayBeforeAdvance, planned);
    if (recoveredMinor > 0) {
      advanceRecoveries.push({ advanceId: adv.advanceId, recoveredMinor });
      advanceRecoveryMinor += recoveredMinor;
      remainingPayBeforeAdvance -= recoveredMinor;
    }
  }

  const totalDeductionsMinor = statutoryDeductionsMinor + advanceRecoveryMinor;
  const netPayMinor = Math.max(0, earnedGrossMinor - totalDeductionsMinor);

  return {
    employeeId: structure.employeeId,
    year,
    month,
    financialYear: getFinancialYearBounds(new Date(Date.UTC(year, month - 1, 1)), 4).label,
    basisDays,
    presentDays,
    halfDays,
    paidLeaveDays,
    unpaidLeaveDays,
    absentDays,
    holidayDays,
    payableDays,
    overtimeMinutes,
    baseGrossMonthlyMinor,
    earnedBasicMinor,
    earnedHraMinor,
    earnedAllowancesMinor,
    overtimePayMinor,
    earnedGrossMinor,
    pfDeductionMinor,
    esiDeductionMinor,
    professionalTaxMinor,
    tdsDeductionMinor,
    statutoryDeductionsMinor,
    advanceRecoveryMinor,
    advanceRecoveries,
    totalDeductionsMinor,
    netPayMinor,
  };
}

export function buildPrintablePayslipHtml(params: {
  companyName: string;
  companyAddress?: string | null;
  employeeCode: string;
  employeeName: string;
  designation?: string | null;
  payslipNo: string;
  periodLabel: string;
  calc: MonthlyPayrollCalculation;
}): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const c = params.calc;
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Payslip ${esc(params.payslipNo)}</title>
  <style>
    body { font-family: Inter, system-ui, sans-serif; color: #0F172A; padding: 28px; max-width: 780px; margin: auto; }
    .header { border-bottom: 2px solid #0F172A; padding-bottom: 12px; margin-bottom: 16px; display: flex; justify-content: space-between; }
    .muted { color: #64748B; font-size: 12px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 13px; }
    th, td { border: 1px solid #E2E8F0; padding: 8px 10px; text-align: left; }
    th { background: #F8FAFC; font-weight: 600; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .net { background: #0F172A; color: #FFFFFF; padding: 12px 16px; border-radius: 6px; display: flex; justify-content: space-between; font-weight: 700; font-size: 16px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div style="font-size:18px;font-weight:700;">${esc(params.companyName)}</div>
      <div class="muted">${esc(params.companyAddress || 'Single-Company Multi-Store Retail ERP')}</div>
    </div>
    <div style="text-align:right;">
      <div style="font-size:15px;font-weight:700;">SALARY PAYSLIP</div>
      <div class="muted">${esc(c.financialYear)} • ${esc(params.periodLabel)} • ${esc(params.payslipNo)}</div>
    </div>
  </div>
  <div class="grid">
    <div><strong>Employee:</strong> ${esc(params.employeeName)} (${esc(params.employeeCode)})</div>
    <div><strong>Designation:</strong> ${esc(params.designation || 'Retail Staff')}</div>
    <div><strong>Payable Days:</strong> ${c.payableDays} / ${c.basisDays}</div>
    <div><strong>Attendance:</strong> P:${c.presentDays} · HD:${c.halfDays} · PL:${c.paidLeaveDays} · LOP:${c.absentDays + c.unpaidLeaveDays}</div>
  </div>
  <table>
    <thead>
      <tr><th>Earnings</th><th class="num">Amount</th><th>Deductions</th><th class="num">Amount</th></tr>
    </thead>
    <tbody>
      <tr><td>Basic Pay</td><td class="num">${formatInrFromMinor(c.earnedBasicMinor)}</td><td>Provident Fund (PF)</td><td class="num">${formatInrFromMinor(c.pfDeductionMinor)}</td></tr>
      <tr><td>HRA</td><td class="num">${formatInrFromMinor(c.earnedHraMinor)}</td><td>ESI</td><td class="num">${formatInrFromMinor(c.esiDeductionMinor)}</td></tr>
      <tr><td>Allowances (DA/Special/Conv)</td><td class="num">${formatInrFromMinor(c.earnedAllowancesMinor)}</td><td>Professional Tax &amp; TDS</td><td class="num">${formatInrFromMinor(c.professionalTaxMinor + c.tdsDeductionMinor)}</td></tr>
      <tr><td>Overtime (${c.overtimeMinutes} min)</td><td class="num">${formatInrFromMinor(c.overtimePayMinor)}</td><td>Salary Advance Recovery</td><td class="num">${formatInrFromMinor(c.advanceRecoveryMinor)}</td></tr>
      <tr><th>Gross Earnings</th><th class="num">${formatInrFromMinor(c.earnedGrossMinor)}</th><th>Total Deductions</th><th class="num">${formatInrFromMinor(c.totalDeductionsMinor)}</th></tr>
    </tbody>
  </table>
  <div class="net">
    <span>Net Payable Salary</span>
    <span>${formatInrFromMinor(c.netPayMinor)}</span>
  </div>
</body>
</html>`;
}
