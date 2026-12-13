-- 0015_serverless_durable_jobs_and_quotas.sql
-- Additive, backward-compatible Durable PostgreSQL Job Queue, Cron Deduplication,
-- Async Report Jobs, and Free-Tier Quota Snapshot tables & atomic RPCs.
-- DO NOT execute on production without staging verification & explicit approval.

begin;

-- 1. Durable PostgreSQL-backed background job queue (survives serverless termination & restarts)
create table if not exists public.durable_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  job_type text not null,
  payload jsonb not null default '{}',
  status text not null default 'queued'
    check (status in ('queued', 'running', 'completed', 'failed', 'dead_letter', 'cancelled')),
  priority integer not null default 100,
  idempotency_key text not null,
  locked_by text,
  lease_expires_at timestamptz,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 5 check (max_attempts >= 1),
  next_run_at timestamptz not null default now(),
  timeout_seconds integer not null default 240 check (timeout_seconds >= 10),
  progress_percent integer not null default 0 check (progress_percent between 0 and 100),
  checkpoint jsonb not null default '{}',
  result jsonb,
  error_message text,
  requested_by_employee_id uuid,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, idempotency_key)
);

create index if not exists idx_durable_jobs_claimable
  on public.durable_jobs(tenant_id, status, next_run_at, priority, created_at);

-- 2. Cron execution deduplication & missed-schedule audit log
create table if not exists public.cron_executions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  cron_name text not null,
  business_date_ist date not null,
  schedule_key text not null,
  triggered_by text not null default 'vercel_cron',
  status text not null default 'enqueued' check (status in ('enqueued', 'completed', 'failed', 'skipped')),
  durable_job_id uuid,
  metadata jsonb not null default '{}',
  executed_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, schedule_key)
);

-- 3. Async / chunked report jobs (prevents serverless timeout & response size limits)
create table if not exists public.report_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  company_id uuid not null,
  location_id uuid,
  requested_by_employee_id uuid not null,
  report_type text not null,
  format text not null check (format in ('json', 'csv', 'tsv', 'html_pdf')),
  filters jsonb not null default '{}',
  status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'failed', 'expired')),
  row_count integer not null default 0,
  size_bytes bigint not null default 0,
  storage_provider text,
  storage_path text,
  durable_job_id uuid,
  error_message text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique(tenant_id, id),
  foreign key(tenant_id, company_id) references public.companies(tenant_id, id)
);

-- 4. Resource & free-tier quota telemetry snapshots
create table if not exists public.quota_snapshots (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  provider text not null,
  metric_key text not null,
  used_value numeric not null default 0,
  limit_value numeric not null default 0,
  unit text not null,
  usage_percent numeric(6,2) not null default 0,
  threshold_level text not null default 'ok' check (threshold_level in ('ok', 'warning_70', 'warning_85', 'critical_95')),
  source text not null default 'measured',
  recorded_at timestamptz not null default now(),
  unique(tenant_id, id)
);

-- 5. Atomic PostgreSQL RPC: claim durable jobs with FOR UPDATE SKIP LOCKED + expired lease recovery
create or replace function public.claim_durable_jobs(
  p_tenant_id uuid,
  p_worker_id text,
  p_limit integer default 5,
  p_lease_seconds integer default 120
)
returns setof public.durable_jobs
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with candidate as (
    select id
    from public.durable_jobs
    where tenant_id = p_tenant_id
      and (
        (status = 'queued' and next_run_at <= now())
        or (status = 'failed' and attempt_count < max_attempts and next_run_at <= now())
        or (status = 'running' and lease_expires_at is not null and lease_expires_at < now() and attempt_count < max_attempts)
      )
    order by priority asc, created_at asc
    limit greatest(1, least(p_limit, 25))
    for update skip locked
  )
  update public.durable_jobs j
  set
    status = 'running',
    locked_by = p_worker_id,
    lease_expires_at = now() + make_interval(secs => greatest(30, p_lease_seconds)),
    attempt_count = j.attempt_count + 1,
    started_at = coalesce(j.started_at, now()),
    updated_at = now()
  from candidate
  where j.id = candidate.id
  returning j.*;
end;
$$;

-- 6. Atomic PostgreSQL RPC: measure actual database size & row counts for Free Quota Dashboard
create or replace function public.get_database_usage_stats()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_db_bytes bigint;
  v_table_stats jsonb;
begin
  select pg_database_size(current_database()) into v_db_bytes;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'tableName', relname,
        'estimatedRows', n_live_tup,
        'totalBytes', pg_total_relation_size(relid)
      )
      order by pg_total_relation_size(relid) desc
    ),
    '[]'::jsonb
  )
  into v_table_stats
  from (
    select relid, relname, n_live_tup
    from pg_stat_user_tables
    where schemaname = 'public'
    order by pg_total_relation_size(relid) desc
    limit 20
  ) top_tables;

  return jsonb_build_object(
    'databaseBytes', v_db_bytes,
    'freePlanLimitBytes', 524288000,
    'topTables', v_table_stats,
    'measuredAt', now()
  );
end;
$$;

-- 7. Enforce RLS and revoke direct anon/authenticated access on all new tables
do $$
declare t text;
begin
  foreach t in array array[
    'durable_jobs',
    'cron_executions',
    'report_jobs',
    'quota_snapshots'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('create index if not exists idx_%I_tenant on public.%I(tenant_id)', t, t);
  end loop;
end $$;

revoke all on function public.claim_durable_jobs(uuid, text, integer, integer) from anon, authenticated;
revoke all on function public.get_database_usage_stats() from anon, authenticated;

-- 8. Seed quota & jobs RBAC permissions safely
insert into public.permissions (tenant_id, code)
select t.id, perm.code
from public.tenants t
cross join (
  values
    ('jobs.view'),
    ('jobs.manage'),
    ('quotas.view')
) as perm(code)
on conflict (tenant_id, code) do nothing;

commit;
