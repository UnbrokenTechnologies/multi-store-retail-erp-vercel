-- 0013_hr_payroll_attendance.sql
-- Non-destructive HR, Salary Structure, Attendance, Leave, Advances & Payroll tables.
-- Review and apply upon explicit approval.

begin;

create table if not exists public.employee_salary_structures (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  employee_id uuid not null,
  basic_minor bigint not null default 0 check (basic_minor >= 0),
  hra_minor bigint not null default 0 check (hra_minor >= 0),
  da_minor bigint not null default 0 check (da_minor >= 0),
  special_allowance_minor bigint not null default 0 check (special_allowance_minor >= 0),
  conveyance_minor bigint not null default 0 check (conveyance_minor >= 0),
  pf_deduction_minor bigint not null default 0 check (pf_deduction_minor >= 0),
  esi_deduction_minor bigint not null default 0 check (esi_deduction_minor >= 0),
  professional_tax_minor bigint not null default 0 check (professional_tax_minor >= 0),
  tds_deduction_minor bigint not null default 0 check (tds_deduction_minor >= 0),
  overtime_hourly_rate_minor bigint not null default 0 check (overtime_hourly_rate_minor >= 0),
  working_days_basis text not null default 'calendar_days' check (working_days_basis in ('calendar_days', 'fixed_26', 'fixed_30')),
  annual_leave_quota integer not null default 12 check (annual_leave_quota >= 0),
  sick_leave_quota integer not null default 6 check (sick_leave_quota >= 0),
  casual_leave_quota integer not null default 6 check (casual_leave_quota >= 0),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, employee_id),
  foreign key(tenant_id, employee_id) references public.employees(tenant_id, id)
);

create table if not exists public.employee_attendance (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  employee_id uuid not null,
  location_id uuid,
  attendance_date date not null,
  status text not null check (status in ('present', 'half_day', 'absent', 'paid_leave', 'unpaid_leave', 'holiday', 'weekly_off')),
  check_in_time text,
  check_out_time text,
  overtime_minutes integer not null default 0 check (overtime_minutes >= 0),
  remarks text,
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, employee_id, attendance_date),
  foreign key(tenant_id, employee_id) references public.employees(tenant_id, id)
);

create table if not exists public.employee_leave_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  employee_id uuid not null,
  leave_type text not null check (leave_type in ('annual', 'sick', 'casual', 'unpaid')),
  from_date date not null,
  to_date date not null,
  days_count numeric(5,2) not null check (days_count > 0),
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by_employee_id uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  foreign key(tenant_id, employee_id) references public.employees(tenant_id, id)
);

create table if not exists public.employee_advances (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  employee_id uuid not null,
  amount_minor bigint not null check (amount_minor > 0),
  recovered_minor bigint not null default 0 check (recovered_minor >= 0),
  monthly_installment_minor bigint not null default 0 check (monthly_installment_minor >= 0),
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'disbursed', 'recovered', 'rejected')),
  decided_by_employee_id uuid,
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  foreign key(tenant_id, employee_id) references public.employees(tenant_id, id)
);

create table if not exists public.payroll_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  year integer not null,
  month integer not null check (month between 1 and 12),
  status text not null default 'draft' check (status in ('draft', 'approved', 'paid')),
  total_gross_minor bigint not null default 0,
  total_net_minor bigint not null default 0,
  created_by_employee_id uuid,
  approved_by_employee_id uuid,
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, year, month)
);

create table if not exists public.employee_payslips (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  payroll_run_id uuid not null,
  employee_id uuid not null,
  payslip_no text not null,
  year integer not null,
  month integer not null check (month between 1 and 12),
  payable_days numeric(5,2) not null,
  gross_minor bigint not null check (gross_minor >= 0),
  deductions_minor bigint not null check (deductions_minor >= 0),
  advance_recovered_minor bigint not null default 0 check (advance_recovered_minor >= 0),
  net_pay_minor bigint not null check (net_pay_minor >= 0),
  breakdown jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, employee_id, year, month),
  foreign key(tenant_id, payroll_run_id) references public.payroll_runs(tenant_id, id),
  foreign key(tenant_id, employee_id) references public.employees(tenant_id, id)
);

do $$
declare t text;
begin
  foreach t in array array[
    'employee_salary_structures',
    'employee_attendance',
    'employee_leave_requests',
    'employee_advances',
    'payroll_runs',
    'employee_payslips'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('create index if not exists idx_%I_tenant on public.%I(tenant_id)', t, t);
  end loop;
end $$;

commit;
