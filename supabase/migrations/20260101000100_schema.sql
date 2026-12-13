-- =============================================================================
-- صندوق التكافل — 01: الامتدادات والجداول الأساسية
-- Sandouq Takaful — schema, constraints and indexes
-- =============================================================================

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon;
revoke all on schema private from authenticated;

do $$ begin
  create type public.admin_role as enum ('owner', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.account_status as enum ('pending', 'approved', 'disabled', 'rejected');
exception when duplicate_object then null; end $$;

-- -----------------------------------------------------------------------------
-- profiles — administrator accounts (linked 1:1 to auth.users)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null check (char_length(btrim(full_name)) between 2 and 80),
  phone       text not null unique check (phone ~ '^[0-9]{8,15}$'),
  role        public.admin_role not null default 'admin',
  status      public.account_status not null default 'pending',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.profiles is 'Administrator profiles. Financial access is granted only when status = approved.';

create index if not exists profiles_status_idx on public.profiles (status);
create index if not exists profiles_role_idx on public.profiles (role);

-- -----------------------------------------------------------------------------
-- members — community members (never log in)
-- -----------------------------------------------------------------------------
create table if not exists public.members (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null check (char_length(btrim(full_name)) between 2 and 80),
  phone       text check (phone is null or phone ~ '^[0-9]{6,15}$'),
  joined_at   date not null default current_date,
  notes       text check (notes is null or char_length(notes) <= 500),
  is_active   boolean not null default true,
  created_by  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists members_active_idx on public.members (is_active);
create index if not exists members_joined_idx on public.members (joined_at);
create index if not exists members_name_trgm_idx on public.members using gin (full_name gin_trgm_ops);

-- -----------------------------------------------------------------------------
-- membership_events — join / archive / restore history
-- -----------------------------------------------------------------------------
create table if not exists public.membership_events (
  id             uuid primary key default gen_random_uuid(),
  member_id      uuid not null references public.members (id) on delete cascade,
  event_type     text not null check (event_type in ('joined', 'archived', 'restored')),
  effective_date date not null default current_date,
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now()
);

create index if not exists membership_events_member_idx on public.membership_events (member_id, effective_date desc);

-- -----------------------------------------------------------------------------
-- contributions
-- -----------------------------------------------------------------------------
create table if not exists public.contributions (
  id                uuid primary key default gen_random_uuid(),
  member_id         uuid not null references public.members (id) on delete restrict,
  amount_minor      bigint not null check (amount_minor > 0 and amount_minor <= 100000000000),
  contribution_month smallint not null check (contribution_month between 1 and 12),
  financial_year    smallint not null check (financial_year between 2020 and 2200),
  payment_date      date not null default current_date check (payment_date >= date '2020-01-01'),
  notes             text check (notes is null or char_length(notes) <= 500),
  created_by        uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  client_request_id uuid not null default gen_random_uuid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint contributions_client_request_unique unique (client_request_id)
);

create index if not exists contributions_year_month_idx on public.contributions (financial_year, contribution_month);
create index if not exists contributions_member_year_idx on public.contributions (member_id, financial_year, contribution_month);
create index if not exists contributions_created_at_idx on public.contributions (created_at desc);

-- -----------------------------------------------------------------------------
-- expenses
-- -----------------------------------------------------------------------------
create table if not exists public.expenses (
  id                uuid primary key default gen_random_uuid(),
  title             text not null check (char_length(btrim(title)) between 2 and 120),
  amount_minor      bigint not null check (amount_minor > 0 and amount_minor <= 100000000000),
  expense_date      date not null default current_date check (expense_date >= date '2020-01-01'),
  financial_year    smallint not null check (financial_year between 2020 and 2200),
  notes             text check (notes is null or char_length(notes) <= 500),
  created_by        uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  client_request_id uuid not null default gen_random_uuid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint expenses_client_request_unique unique (client_request_id)
);

create index if not exists expenses_year_date_idx on public.expenses (financial_year, expense_date desc);
create index if not exists expenses_created_at_idx on public.expenses (created_at desc);

-- -----------------------------------------------------------------------------
-- fund_settings — singleton row
-- -----------------------------------------------------------------------------
create table if not exists public.fund_settings (
  id                     smallint primary key default 1 check (id = 1),
  community_name         text not null default 'صندوق التكافل'
                           check (char_length(btrim(community_name)) between 2 and 60),
  currency               text not null default 'MRU' check (currency = 'MRU'),
  active_financial_year  smallint not null default extract(year from current_date)::smallint
                           check (active_financial_year between 2020 and 2200),
  opening_balance_minor  bigint not null default 0,
  reset_in_progress      boolean not null default false,
  updated_at             timestamptz not null default now()
);

insert into public.fund_settings (id) values (1)
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- audit_logs — financial & security actions only
-- -----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id               uuid primary key default gen_random_uuid(),
  administrator_id uuid references public.profiles (id) on delete set null,
  action           text not null,
  entity_type      text not null,
  entity_id        uuid,
  previous_values  jsonb,
  new_values       jsonb,
  created_at       timestamptz not null default now()
);

create index if not exists audit_logs_created_idx on public.audit_logs (created_at desc);
create index if not exists audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index if not exists audit_logs_admin_idx on public.audit_logs (administrator_id);

-- -----------------------------------------------------------------------------
-- private authentication tables (never reachable from the public API)
-- -----------------------------------------------------------------------------
create table if not exists private.admin_credentials (
  user_id              uuid primary key references auth.users (id) on delete cascade,
  pin_hash             text not null,
  pin_salt             text not null,
  failed_attempts      integer not null default 0 check (failed_attempts >= 0),
  locked_until         timestamptz,
  reset_code_hash      text,
  reset_code_expires_at timestamptz,
  pin_updated_at       timestamptz not null default now(),
  last_login_at        timestamptz,
  created_at           timestamptz not null default now()
);

create table if not exists private.auth_rate_limits (
  key                text primary key,
  attempts           integer not null default 0,
  window_started_at  timestamptz not null default now(),
  locked_until       timestamptz
);

create index if not exists auth_rate_limits_locked_idx on private.auth_rate_limits (locked_until);
