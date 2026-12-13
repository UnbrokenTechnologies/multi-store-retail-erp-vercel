-- 0014_backup_recovery_system.sql
-- Additive, backward-compatible Enterprise Backup, Restore, Smart Rollback & Disaster Recovery schema.
-- Preserves all 0001..0013 tables, migrations, RLS policies, and single-company constraints.
-- DO NOT execute on production without staging drill & explicit administrator approval.

begin;

-- 1. Single-company backup configuration & schedules (Asia/Kolkata default)
create table if not exists public.backup_settings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  company_id uuid not null,
  timezone text not null default 'Asia/Kolkata',
  auto_daily_enabled boolean not null default true,
  daily_backup_time_ist text not null default '00:00',
  auto_weekly_enabled boolean not null default true,
  weekly_day_of_week integer not null default 0 check (weekly_day_of_week between 0 and 6),
  auto_monthly_enabled boolean not null default true,
  auto_fy_end_enabled boolean not null default true,
  local_pos_hourly_enabled boolean not null default true,
  store_closing_backup_enabled boolean not null default true,
  storage_provider text not null default 'local_encrypted' check (storage_provider in ('local_encrypted', 'supabase_private', 's3_compatible')),
  offsite_copy_enabled boolean not null default true,
  compression_enabled boolean not null default true,
  encryption_required boolean not null default true,
  retention_daily_days integer not null default 30 check (retention_daily_days >= 7),
  retention_weekly_weeks integer not null default 12 check (retention_weekly_weeks >= 4),
  retention_monthly_months integer not null default 12 check (retention_monthly_months >= 3),
  retention_local_pos_days integer not null default 7 check (retention_local_pos_days >= 1),
  retention_pre_restore_days integer not null default 90 check (retention_pre_restore_days >= 90),
  retention_financial_years integer not null default 8 check (retention_financial_years >= 5),
  storage_quota_mb bigint not null default 51200 check (storage_quota_mb >= 500),
  rpo_target_hours integer not null default 24 check (rpo_target_hours >= 1),
  rto_target_minutes integer not null default 60 check (rto_target_minutes >= 5),
  notify_on_success boolean not null default false,
  notify_on_failure boolean not null default true,
  notification_emails jsonb not null default '[]',
  updated_by_employee_id uuid,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, company_id),
  foreign key(tenant_id, company_id) references public.companies(tenant_id, id)
);

create table if not exists public.backup_schedules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  schedule_type text not null check (schedule_type in ('daily', 'weekly', 'monthly', 'fy_end', 'local_hourly', 'store_closing')),
  cron_expression text not null,
  timezone text not null default 'Asia/Kolkata',
  enabled boolean not null default true,
  lock_token text,
  lock_expires_at timestamptz,
  last_run_at timestamptz,
  last_success_at timestamptz,
  next_run_at timestamptz,
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, schedule_type)
);

-- 2. Central backup jobs, immutable encrypted artifacts & verification history
create table if not exists public.backup_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  company_id uuid not null,
  location_id uuid,
  backup_type text not null check (backup_type in ('daily', 'weekly', 'monthly', 'fy_end', 'manual', 'pre_restore', 'pre_migration', 'pre_update', 'store_closing', 'local_hourly')),
  status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'failed', 'cancelled')),
  storage_provider text not null,
  idempotency_key text not null,
  trigger_reason text not null,
  requested_by_employee_id uuid,
  attempt_count integer not null default 1 check (attempt_count >= 1),
  started_at timestamptz,
  completed_at timestamptz,
  duration_ms bigint,
  error_message text,
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, idempotency_key),
  foreign key(tenant_id, company_id) references public.companies(tenant_id, id)
);

create table if not exists public.backup_artifacts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  backup_job_id uuid not null,
  backup_type text not null,
  storage_provider text not null,
  storage_path text not null,
  offsite_storage_path text,
  compression text not null default 'gzip',
  encryption_alg text not null default 'aes-256-gcm',
  plaintext_sha256 text not null,
  ciphertext_sha256 text not null,
  raw_size_bytes bigint not null check (raw_size_bytes >= 0),
  encrypted_size_bytes bigint not null check (encrypted_size_bytes >= 0),
  schema_version text not null default '0014',
  app_version text not null default '1.0.0',
  table_counts jsonb not null default '{}',
  non_db_manifest jsonb not null default '{}',
  legal_hold boolean not null default false,
  expires_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  foreign key(tenant_id, backup_job_id) references public.backup_jobs(tenant_id, id)
);

create table if not exists public.backup_verifications (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  artifact_id uuid not null,
  verified_by_employee_id uuid,
  verified boolean not null,
  checksum_matched boolean not null,
  decryption_succeeded boolean not null,
  actual_ciphertext_sha256 text,
  actual_plaintext_sha256 text,
  notes text,
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  foreign key(tenant_id, artifact_id) references public.backup_artifacts(tenant_id, id)
);

-- 3. Restore points, recovery epochs & smart rollback workflow
create table if not exists public.recovery_epochs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  epoch_number bigint not null check (epoch_number >= 1),
  sync_generation text not null,
  master_data_version text not null,
  source_restore_job_id uuid,
  reason text not null,
  activated_by_employee_id uuid,
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, epoch_number)
);

create table if not exists public.restore_points (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  artifact_id uuid,
  point_type text not null check (point_type in ('snapshot', 'pre_restore_safety', 'pitr_window', 'day_close')),
  business_date_ist date,
  point_timestamp timestamptz not null,
  pitr_supported boolean not null default false,
  schema_version text not null default '0014',
  app_version text not null default '1.0.0',
  recovery_epoch bigint not null default 1,
  label text not null,
  created_at timestamptz not null default now(),
  unique(tenant_id, id)
);

create table if not exists public.restore_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  company_id uuid not null,
  method text not null check (method in ('smart_date_rollback', 'transaction_reversal', 'store_wise_recovery', 'point_in_time_recovery', 'full_database_restore')),
  scope_type text not null check (scope_type in ('company_date_range', 'single_store', 'multi_store', 'all_stores', 'terminal', 'transaction', 'full_database')),
  target_business_date date,
  from_business_date date,
  to_business_date date,
  target_timestamp timestamptz,
  location_ids jsonb not null default '[]',
  register_ids jsonb not null default '[]',
  transaction_entity_type text,
  transaction_ids jsonb not null default '[]',
  restore_point_id uuid,
  reason text not null,
  plan_hash text not null,
  idempotency_key text not null,
  status text not null default 'pending_approval' check (status in ('previewed', 'pending_approval', 'approved', 'rejected', 'safety_backup_verified', 'executing', 'completed', 'failed', 'cancelled', 'undone')),
  requires_dual_control boolean not null default false,
  expand_cross_store_scope boolean not null default false,
  allow_closed_period_override boolean not null default false,
  requested_by_employee_id uuid not null,
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, idempotency_key),
  foreign key(tenant_id, company_id) references public.companies(tenant_id, id),
  foreign key(tenant_id, requested_by_employee_id) references public.employees(tenant_id, id)
);

create table if not exists public.restore_impacts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  restore_request_id uuid not null,
  impact_summary jsonb not null,
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, restore_request_id),
  foreign key(tenant_id, restore_request_id) references public.restore_requests(tenant_id, id)
);

create table if not exists public.restore_approvals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  restore_request_id uuid not null,
  decision text not null check (decision in ('approved', 'rejected')),
  approver_employee_id uuid not null,
  notes text,
  decided_at timestamptz not null default now(),
  unique(tenant_id, id),
  foreign key(tenant_id, restore_request_id) references public.restore_requests(tenant_id, id),
  foreign key(tenant_id, approver_employee_id) references public.employees(tenant_id, id)
);

create table if not exists public.restore_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  restore_request_id uuid not null,
  safety_backup_artifact_id uuid,
  executed_by_employee_id uuid not null,
  pre_epoch bigint not null,
  post_epoch bigint not null,
  status text not null check (status in ('running', 'completed', 'failed', 'undone')),
  validation_report jsonb not null default '{}',
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  error_message text,
  unique(tenant_id, id),
  foreign key(tenant_id, restore_request_id) references public.restore_requests(tenant_id, id)
);

create table if not exists public.rollback_transactions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  restore_job_id uuid not null,
  original_entity_type text not null,
  original_entity_id uuid not null,
  original_document_no text,
  compensating_entity_type text not null,
  compensating_entity_id uuid not null,
  compensating_document_no text,
  amount_minor bigint not null default 0,
  idempotency_key text not null,
  reversed_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, idempotency_key),
  foreign key(tenant_id, restore_job_id) references public.restore_jobs(tenant_id, id)
);

-- 4. Offline quarantine, maintenance mode, device backup telemetry, notifications & immutable audit logs
create table if not exists public.sync_quarantine (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  device_id uuid not null,
  location_id uuid not null,
  event_key text not null,
  device_epoch bigint not null default 1,
  server_epoch bigint not null default 1,
  sync_generation text,
  payload jsonb not null,
  reason text not null,
  status text not null default 'quarantined' check (status in ('quarantined', 'reconciled_posted', 'rejected_preserved')),
  resolution_notes text,
  resolved_by_employee_id uuid,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, event_key)
);

create table if not exists public.maintenance_sessions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  mode text not null check (mode in ('full_system', 'store_specific', 'terminal_specific', 'read_only')),
  active boolean not null default true,
  reason text not null,
  location_ids jsonb not null default '[]',
  register_ids jsonb not null default '[]',
  activated_by_employee_id uuid not null,
  deactivated_by_employee_id uuid,
  scheduled_until timestamptz,
  activated_at timestamptz not null default now(),
  deactivated_at timestamptz,
  unique(tenant_id, id)
);

create table if not exists public.device_backup_status (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  device_id uuid not null,
  location_id uuid not null,
  last_backup_id text not null,
  trigger_type text not null,
  storage_type text not null check (storage_type in ('sqlite', 'indexeddb')),
  checksum_sha256 text not null,
  size_bytes bigint not null default 0,
  pending_outbox_count integer not null default 0,
  verified boolean not null default false,
  encrypted boolean not null default true,
  recovery_epoch bigint not null default 1,
  reported_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, device_id),
  foreign key(tenant_id, device_id) references public.devices(tenant_id, id)
);

create table if not exists public.recovery_audit_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  employee_id uuid,
  action text not null,
  target_type text not null,
  target_id text,
  details jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique(tenant_id, id)
);

create table if not exists public.backup_notifications (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  severity text not null check (severity in ('info', 'warning', 'error')),
  event_type text not null,
  title text not null,
  message text not null,
  metadata jsonb not null default '{}',
  acknowledged boolean not null default false,
  acknowledged_by_employee_id uuid,
  created_at timestamptz not null default now(),
  unique(tenant_id, id)
);

-- 5. Additive epoch & business date metadata on existing tables
alter table public.sync_events
  add column if not exists recovery_epoch bigint not null default 1,
  add column if not exists sync_generation text;

alter table public.sales_invoices
  add column if not exists business_date date;

-- 6. Immutable protection for recovery_audit_logs (prevents UPDATE/DELETE)
create or replace function public.prevent_recovery_audit_mutation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'recovery_audit_logs is append-only and cannot be modified or deleted';
end;
$$;

drop trigger if exists trg_immutable_recovery_audit on public.recovery_audit_logs;
create trigger trg_immutable_recovery_audit
  before update or delete on public.recovery_audit_logs
  for each row execute function public.prevent_recovery_audit_mutation();

-- 7. Enforce RLS and revoke direct anon/authenticated access on all new DR tables
do $$
declare t text;
begin
  foreach t in array array[
    'backup_settings',
    'backup_schedules',
    'backup_jobs',
    'backup_artifacts',
    'backup_verifications',
    'recovery_epochs',
    'restore_points',
    'restore_requests',
    'restore_impacts',
    'restore_approvals',
    'restore_jobs',
    'rollback_transactions',
    'sync_quarantine',
    'maintenance_sessions',
    'device_backup_status',
    'recovery_audit_logs',
    'backup_notifications'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('create index if not exists idx_%I_tenant on public.%I(tenant_id)', t, t);
  end loop;
end $$;

-- 8. Seed new granular RBAC permission codes safely for existing tenant(s)
insert into public.permissions (tenant_id, code)
select t.id, perm.code
from public.tenants t
cross join (
  values
    ('backup.view'),
    ('backup.create'),
    ('backup.download'),
    ('backup.verify'),
    ('backup.configure'),
    ('backup.retention.manage'),
    ('backup.delete'),
    ('recovery.view'),
    ('recovery.preview'),
    ('recovery.request'),
    ('recovery.approve'),
    ('recovery.execute'),
    ('recovery.undo'),
    ('recovery.store'),
    ('recovery.transaction'),
    ('recovery.full_database'),
    ('recovery.audit.view'),
    ('maintenance.manage'),
    ('sync.quarantine.review')
) as perm(code)
on conflict (tenant_id, code) do nothing;

commit;
