-- 0012_single_company_erp.sql
-- Non-destructive Single Company, Multi-Store Retail ERP extension migration.
-- Preserves all 0001..0011 tables, relationships, and existing records.
-- Does NOT create SaaS subscription or super-admin tables.
-- Review carefully and run only upon explicit approval against staging first.

begin;

-- 1. Single-Company Profile, Multi-GST Registrations & Branches
alter table public.companies
  add column if not exists pan text,
  add column if not exists logo_url text,
  add column if not exists address text,
  add column if not exists phone text,
  add column if not exists email text,
  add column if not exists state_code text not null default '27',
  add column if not exists currency text not null default 'INR',
  add column if not exists financial_year_start_month integer not null default 4 check (financial_year_start_month between 1 and 12),
  add column if not exists business_vertical text not null default 'general_retail',
  add column if not exists invoice_prefix text not null default 'INV',
  add column if not exists branding jsonb not null default '{}',
  add column if not exists tax_settings jsonb not null default '{"gstEnabled":true,"defaultPlaceOfSupply":"27","taxInclusiveDefault":true}',
  add column if not exists invoice_settings jsonb not null default '{"enableRoundOff":true,"defaultPaperFormat":"80mm"}',
  add column if not exists business_settings jsonb not null default '{"allowCrossStoreReturns":true,"allowNegativeStock":false}',
  add column if not exists active boolean not null default true;

create table if not exists public.company_gst_registrations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  company_id uuid not null,
  gstin text not null,
  state_code text not null,
  legal_name text,
  is_primary boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, gstin),
  foreign key(tenant_id, company_id) references public.companies(tenant_id, id)
);

create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  company_id uuid not null,
  name text not null,
  code text not null,
  region text,
  address text,
  state_code text not null default '27',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, code),
  foreign key(tenant_id, company_id) references public.companies(tenant_id, id)
);

alter table public.locations
  add column if not exists company_id uuid,
  add column if not exists branch_id uuid,
  add column if not exists state_code text not null default '27',
  add column if not exists address text,
  add column if not exists active boolean not null default true;

alter table public.stores
  add column if not exists branch_id uuid,
  add column if not exists address text,
  add column if not exists phone text,
  add column if not exists state_code text not null default '27',
  add column if not exists gstin text,
  add column if not exists manager_employee_id uuid,
  add column if not exists invoice_prefix text,
  add column if not exists opening_hours text,
  add column if not exists has_stockroom boolean not null default false,
  add column if not exists active boolean not null default true;

alter table public.registers
  add column if not exists name text,
  add column if not exists assigned_employee_id uuid,
  add column if not exists printer_config jsonb not null default '{}',
  add column if not exists edc_terminal_id uuid,
  add column if not exists is_open boolean not null default false,
  add column if not exists active boolean not null default true;

-- 2. Enforce Single-Company & Single-Internal-Tenant Guard at Database Level
create or replace function public.enforce_single_company_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count bigint;
begin
  if tg_table_name = 'tenants' then
    select count(*) into v_count from public.tenants;
    if v_count >= 1 then
      raise exception 'Single-company ERP permits only one internal tenant record';
    end if;
  elsif tg_table_name = 'companies' then
    select count(*) into v_count from public.companies;
    if v_count >= 1 then
      raise exception 'Single-company ERP permits only one company record';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_single_tenant_guard on public.tenants;
create trigger trg_single_tenant_guard
  before insert on public.tenants
  for each row execute function public.enforce_single_company_guard();

drop trigger if exists trg_single_company_guard on public.companies;
create trigger trg_single_company_guard
  before insert on public.companies
  for each row execute function public.enforce_single_company_guard();

-- Revoke public/client execution on legacy SaaS RPCs
do $$
begin
  if exists (select 1 from pg_proc where proname = 'create_tenant') then
    revoke all on function public.create_tenant(text, text, text) from public, anon, authenticated;
  end if;
  if exists (select 1 from pg_proc where proname = 'claim_platform_admin') then
    revoke all on function public.claim_platform_admin() from public, anon, authenticated;
  end if;
  if exists (select 1 from pg_proc where proname = 'is_platform_admin') then
    revoke all on function public.is_platform_admin() from public, anon, authenticated;
  end if;
exception when others then
  null;
end $$;

-- 3. RBAC Granularity, Invitations & Session Management
alter table public.roles
  add column if not exists description text,
  add column if not exists is_system boolean not null default false;

alter table public.permissions
  add column if not exists application text,
  add column if not exists module text,
  add column if not exists feature text,
  add column if not exists action text;

alter table public.employees
  add column if not exists designation text,
  add column if not exists phone text,
  add column if not exists email text;

create table if not exists public.employee_registers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  employee_id uuid not null,
  register_id uuid not null,
  created_at timestamptz not null default now(),
  unique(tenant_id, employee_id, register_id),
  foreign key(tenant_id, employee_id) references public.employees(tenant_id, id),
  foreign key(tenant_id, register_id) references public.registers(tenant_id, id)
);

create table if not exists public.employee_invitations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  email text not null,
  name text not null,
  employee_code text not null,
  designation text,
  role_ids jsonb not null default '[]',
  location_ids jsonb not null default '[]',
  register_ids jsonb not null default '[]',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique(tenant_id, email)
);

create table if not exists public.user_sessions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  user_id uuid not null,
  employee_id uuid,
  device_label text,
  ip_address text,
  revoked boolean not null default false,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 4. Catalog, Store-Specific Pricing/Availability & Customers
alter table public.product_variants
  add column if not exists mrp_minor bigint not null default 0 check (mrp_minor >= 0),
  add column if not exists purchase_price_minor bigint not null default 0 check (purchase_price_minor >= 0),
  add column if not exists wholesale_price_minor bigint not null default 0 check (wholesale_price_minor >= 0),
  add column if not exists min_stock numeric(18,3) not null default 0,
  add column if not exists reorder_level numeric(18,3) not null default 0,
  add column if not exists image_url text,
  add column if not exists tax_inclusive boolean not null default true,
  add column if not exists track_batches boolean not null default false,
  add column if not exists track_serials boolean not null default false,
  add column if not exists active boolean not null default true;

create table if not exists public.store_product_overrides (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  location_id uuid not null,
  variant_id uuid not null,
  available boolean not null default true,
  selling_price_minor bigint check (selling_price_minor >= 0),
  mrp_minor bigint check (mrp_minor >= 0),
  min_stock numeric(18,3),
  reorder_level numeric(18,3),
  updated_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, location_id, variant_id),
  foreign key(tenant_id, location_id) references public.locations(tenant_id, id),
  foreign key(tenant_id, variant_id) references public.product_variants(tenant_id, id)
);

create table if not exists public.customer_groups (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  name text not null,
  discount_percent numeric(5,2) not null default 0 check (discount_percent between 0 and 100),
  price_list_id uuid,
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, name)
);

alter table public.customers
  add column if not exists phone text,
  add column if not exists email text,
  add column if not exists gstin text,
  add column if not exists customer_group_id uuid,
  add column if not exists credit_limit_minor bigint not null default 0,
  add column if not exists outstanding_minor bigint not null default 0;

-- 5. Procurement & Stock Transfers
create table if not exists public.purchase_requisitions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  document_no text not null,
  location_id uuid not null,
  requested_by_employee_id uuid,
  status text not null default 'draft',
  notes text,
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, document_no),
  foreign key(tenant_id, location_id) references public.locations(tenant_id, id)
);

create table if not exists public.purchase_requisitions_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  document_id uuid not null,
  variant_id uuid not null,
  quantity numeric(18,3) not null check (quantity > 0),
  estimated_cost_minor bigint not null default 0 check (estimated_cost_minor >= 0),
  created_at timestamptz not null default now(),
  foreign key(tenant_id, document_id) references public.purchase_requisitions(tenant_id, id),
  foreign key(tenant_id, variant_id) references public.product_variants(tenant_id, id)
);

create table if not exists public.purchase_invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  document_no text not null,
  supplier_id uuid not null,
  location_id uuid not null,
  goods_receipt_id uuid,
  total_minor bigint not null default 0 check (total_minor >= 0),
  tax_minor bigint not null default 0 check (tax_minor >= 0),
  paid_minor bigint not null default 0 check (paid_minor >= 0),
  status text not null default 'draft',
  created_at timestamptz not null default now(),
  unique(tenant_id, id),
  unique(tenant_id, document_no),
  foreign key(tenant_id, supplier_id) references public.suppliers(tenant_id, id),
  foreign key(tenant_id, location_id) references public.locations(tenant_id, id)
);

create table if not exists public.purchase_invoices_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  document_id uuid not null,
  variant_id uuid not null,
  quantity numeric(18,3) not null check (quantity > 0),
  unit_cost_minor bigint not null default 0 check (unit_cost_minor >= 0),
  tax_minor bigint not null default 0 check (tax_minor >= 0),
  created_at timestamptz not null default now(),
  foreign key(tenant_id, document_id) references public.purchase_invoices(tenant_id, id),
  foreign key(tenant_id, variant_id) references public.product_variants(tenant_id, id)
);

create table if not exists public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  supplier_id uuid not null,
  purchase_invoice_id uuid,
  amount_minor bigint not null check (amount_minor > 0),
  method text not null,
  reference text,
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key(tenant_id, supplier_id) references public.suppliers(tenant_id, id)
);

alter table public.stock_balances
  add column if not exists reserved_quantity numeric(18,3) not null default 0,
  add column if not exists in_transit_quantity numeric(18,3) not null default 0;

alter table public.stock_transfers
  add column if not exists notes text,
  add column if not exists requested_by_employee_id uuid,
  add column if not exists approved_by_employee_id uuid,
  add column if not exists dispatched_at timestamptz,
  add column if not exists received_at timestamptz,
  add column if not exists discrepancy_notes text;

-- 6. Sales GST, Audit Snapshot & Devices
alter table public.sales_invoices
  add column if not exists company_id uuid,
  add column if not exists register_id uuid,
  add column if not exists cashier_employee_id uuid,
  add column if not exists salesperson_employee_id uuid,
  add column if not exists invoice_type text not null default 'B2C' check (invoice_type in ('B2B', 'B2C')),
  add column if not exists place_of_supply text default '27',
  add column if not exists financial_year text,
  add column if not exists subtotal_minor bigint not null default 0,
  add column if not exists discount_minor bigint not null default 0,
  add column if not exists cgst_minor bigint not null default 0,
  add column if not exists sgst_minor bigint not null default 0,
  add column if not exists igst_minor bigint not null default 0,
  add column if not exists round_off_minor bigint not null default 0,
  add column if not exists paid_minor bigint not null default 0,
  add column if not exists idempotency_key text,
  add column if not exists offline_local_id text;

create unique index if not exists sales_invoices_tenant_idem_idx
  on public.sales_invoices(tenant_id, idempotency_key)
  where idempotency_key is not null;

alter table public.sales_invoice_items
  add column if not exists hsn text,
  add column if not exists cgst_minor bigint not null default 0,
  add column if not exists sgst_minor bigint not null default 0,
  add column if not exists igst_minor bigint not null default 0,
  add column if not exists batch_id uuid,
  add column if not exists serial_number_id uuid;

alter table public.audit_sessions
  add column if not exists scope_type text not null default 'full',
  add column if not exists category_id uuid,
  add column if not exists notes text,
  add column if not exists snapshot_at timestamptz default now(),
  add column if not exists submitted_at timestamptz;

alter table public.devices
  add column if not exists name text,
  add column if not exists device_type text not null default 'desktop_pos',
  add column if not exists offline_stock_cap numeric(18,3) not null default 100,
  add column if not exists last_sync_at timestamptz;

-- 7. RLS & Least-Privilege Lockdown on New Tables
do $$
declare t text;
begin
  foreach t in array array[
    'company_gst_registrations',
    'branches',
    'employee_registers',
    'employee_invitations',
    'user_sessions',
    'store_product_overrides',
    'customer_groups',
    'purchase_requisitions',
    'purchase_requisitions_items',
    'purchase_invoices',
    'purchase_invoices_items',
    'supplier_payments'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('create index if not exists idx_%I_tenant on public.%I(tenant_id)', t, t);
  end loop;
end $$;

-- 8. Atomic Transactional PostgreSQL Functions (Row-Locked + Idempotent)
create or replace function public.apply_stock_movement_atomic(
  p_tenant_id uuid,
  p_location_id uuid,
  p_variant_id uuid,
  p_quantity_delta numeric,
  p_event_key text,
  p_reason text,
  p_allow_negative boolean default false
) returns table (applied boolean, duplicate boolean, new_quantity numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing numeric;
  v_next numeric;
begin
  if p_quantity_delta = 0 then
    raise exception 'quantity_delta cannot be zero';
  end if;

  if exists(select 1 from public.stock_movements where tenant_id = p_tenant_id and event_key = p_event_key) then
    select coalesce(quantity, 0) into v_existing
      from public.stock_balances
      where tenant_id = p_tenant_id and location_id = p_location_id and variant_id = p_variant_id;
    return query select false, true, coalesce(v_existing, 0);
    return;
  end if;

  insert into public.stock_balances(tenant_id, location_id, variant_id, quantity)
  values (p_tenant_id, p_location_id, p_variant_id, 0)
  on conflict (tenant_id, location_id, variant_id) do nothing;

  select quantity into v_existing
  from public.stock_balances
  where tenant_id = p_tenant_id and location_id = p_location_id and variant_id = p_variant_id
  for update;

  v_next := coalesce(v_existing, 0) + p_quantity_delta;
  if not p_allow_negative and v_next < 0 then
    raise exception 'Insufficient stock for variant % (available %, delta %)', p_variant_id, v_existing, p_quantity_delta;
  end if;

  update public.stock_balances
  set quantity = v_next
  where tenant_id = p_tenant_id and location_id = p_location_id and variant_id = p_variant_id;

  insert into public.stock_movements(tenant_id, location_id, variant_id, quantity_delta, event_key, reason)
  values (p_tenant_id, p_location_id, p_variant_id, p_quantity_delta, p_event_key, p_reason);

  return query select true, false, v_next;
end;
$$;

create or replace function public.next_document_number(
  p_tenant_id uuid,
  p_register_id uuid,
  p_document_type text,
  p_prefix text default 'INV'
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seq bigint;
begin
  insert into public.document_sequences(tenant_id, register_id, document_type, next_value)
  values (p_tenant_id, p_register_id, p_document_type, 1)
  on conflict (tenant_id, register_id, document_type) do nothing;

  select next_value into v_seq
  from public.document_sequences
  where tenant_id = p_tenant_id and register_id = p_register_id and document_type = p_document_type
  for update;

  update public.document_sequences
  set next_value = v_seq + 1
  where tenant_id = p_tenant_id and register_id = p_register_id and document_type = p_document_type;

  return p_prefix || '-' || lpad(v_seq::text, 6, '0');
end;
$$;

revoke all on function public.apply_stock_movement_atomic(uuid, uuid, uuid, numeric, text, text, boolean) from public, anon, authenticated;
revoke all on function public.next_document_number(uuid, uuid, text, text) from public, anon, authenticated;

commit;
