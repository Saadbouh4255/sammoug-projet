-- =============================================================================
-- صندوق التكافل — 03: أمان الصفوف والصلاحيات
-- Sandouq Takaful — Row Level Security + explicit privileges
-- =============================================================================

alter table public.profiles          enable row level security;
alter table public.members           enable row level security;
alter table public.membership_events enable row level security;
alter table public.contributions     enable row level security;
alter table public.expenses          enable row level security;
alter table public.fund_settings     enable row level security;
alter table public.audit_logs        enable row level security;

-- -----------------------------------------------------------------------------
-- profiles — approved admins may read the directory (no secrets live here).
-- All writes go through owner-only RPCs.
-- -----------------------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
for select to authenticated
using (id = auth.uid() or public.is_approved_admin());

-- -----------------------------------------------------------------------------
-- members — approved admins manage membership. No deletes: archive instead.
-- -----------------------------------------------------------------------------
drop policy if exists members_select on public.members;
create policy members_select on public.members
for select to authenticated
using (public.is_approved_admin());

drop policy if exists members_insert on public.members;
create policy members_insert on public.members
for insert to authenticated
with check (public.is_approved_admin() and created_by = auth.uid());

drop policy if exists members_update on public.members;
create policy members_update on public.members
for update to authenticated
using (public.is_approved_admin())
with check (public.is_approved_admin());

-- -----------------------------------------------------------------------------
-- financial reads — approved admins only. Writes are RPC-only.
-- -----------------------------------------------------------------------------
drop policy if exists contributions_select on public.contributions;
create policy contributions_select on public.contributions
for select to authenticated
using (public.is_approved_admin());

drop policy if exists expenses_select on public.expenses;
create policy expenses_select on public.expenses
for select to authenticated
using (public.is_approved_admin());

drop policy if exists fund_settings_select on public.fund_settings;
create policy fund_settings_select on public.fund_settings
for select to authenticated
using (public.is_approved_admin());

drop policy if exists membership_events_select on public.membership_events;
create policy membership_events_select on public.membership_events
for select to authenticated
using (public.is_approved_admin());

drop policy if exists audit_logs_select_owner on public.audit_logs;
create policy audit_logs_select_owner on public.audit_logs
for select to authenticated
using (public.is_owner());

-- -----------------------------------------------------------------------------
-- Table privileges — start from zero and grant the minimum.
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;

grant select on public.profiles, public.members, public.membership_events,
  public.contributions, public.expenses, public.fund_settings, public.audit_logs
  to authenticated;

grant insert, update on public.members to authenticated;

grant all on all tables in schema public to service_role;

-- Private authentication data is never exposed to API roles.
revoke all on all tables in schema private from public;
revoke all on all tables in schema private from anon;
revoke all on all tables in schema private from authenticated;
grant usage on schema private to service_role;
grant select, insert, update, delete on all tables in schema private to service_role;

-- -----------------------------------------------------------------------------
-- Function privileges
-- -----------------------------------------------------------------------------
revoke all on function public.set_updated_at() from public;
revoke all on function public.audit_row_change() from public;
revoke all on function public.guard_financial_update() from public;
revoke all on function public.enforce_active_year() from public;
revoke all on function public.member_created_event() from public;
revoke all on function public.member_status_event() from public;
revoke all on function public.guard_member_update() from public;

revoke all on function public.is_approved_admin() from public, anon;
revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_approved_admin() to authenticated;
grant execute on function public.is_owner() to authenticated;

revoke all on function public.dashboard_data(smallint, smallint) from public, anon;
revoke all on function public.members_overview(smallint, smallint) from public, anon;
revoke all on function public.create_contribution(uuid, bigint, smallint, date, text, uuid) from public, anon;
revoke all on function public.update_contribution(uuid, bigint, smallint, date, text) from public, anon;
revoke all on function public.delete_contribution(uuid) from public, anon;
revoke all on function public.create_expense(text, bigint, date, text, uuid) from public, anon;
revoke all on function public.update_expense(uuid, text, bigint, date, text) from public, anon;
revoke all on function public.delete_expense(uuid) from public, anon;
revoke all on function public.update_community_name(text) from public, anon;
revoke all on function public.manage_admin(uuid, text) from public, anon;
revoke all on function public.set_admin_role(uuid, public.admin_role) from public, anon;
revoke all on function public.close_financial_year(boolean, text) from public, anon;

grant execute on function public.dashboard_data(smallint, smallint) to authenticated;
grant execute on function public.members_overview(smallint, smallint) to authenticated;
grant execute on function public.create_contribution(uuid, bigint, smallint, date, text, uuid) to authenticated;
grant execute on function public.update_contribution(uuid, bigint, smallint, date, text) to authenticated;
grant execute on function public.delete_contribution(uuid) to authenticated;
grant execute on function public.create_expense(text, bigint, date, text, uuid) to authenticated;
grant execute on function public.update_expense(uuid, text, bigint, date, text) to authenticated;
grant execute on function public.delete_expense(uuid) to authenticated;
grant execute on function public.update_community_name(text) to authenticated;
grant execute on function public.manage_admin(uuid, text) to authenticated;
grant execute on function public.set_admin_role(uuid, public.admin_role) to authenticated;
grant execute on function public.close_financial_year(boolean, text) to authenticated;

-- Private helpers: service_role only.
revoke all on function private.register_pin_failure(uuid, integer, integer) from public, anon, authenticated;
revoke all on function private.clear_pin_failures(uuid) from public, anon, authenticated;
revoke all on function private.consume_attempt(text, integer, integer, integer) from public, anon, authenticated;
revoke all on function private.clear_attempts(text[]) from public, anon, authenticated;
revoke all on function private.set_reset_code(uuid, text, timestamptz) from public, anon, authenticated;

grant execute on function private.register_pin_failure(uuid, integer, integer) to service_role;
grant execute on function private.clear_pin_failures(uuid) to service_role;
grant execute on function private.consume_attempt(text, integer, integer, integer) to service_role;
grant execute on function private.clear_attempts(text[]) to service_role;
grant execute on function private.set_reset_code(uuid, text, timestamptz) to service_role;
