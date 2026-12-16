-- Local verification of schema, RLS and financial RPCs.
-- Run with: docker exec -i sandouq-pg psql -v ON_ERROR_STOP=1 -U postgres -d postgres < scripts/db-test/01_tests.sql
\set ON_ERROR_STOP on
\pset pager off

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'owner@local.test'),
  ('22222222-2222-2222-2222-222222222222', 'admin@local.test'),
  ('33333333-3333-3333-3333-333333333333', 'pending@local.test'),
  ('44444444-4444-4444-4444-444444444444', 'disabled@local.test');

insert into public.profiles (id, full_name, phone, role, status) values
  ('11111111-1111-1111-1111-111111111111', 'خديجة بنت أحمد', '22000001', 'owner', 'approved'),
  ('22222222-2222-2222-2222-222222222222', 'مريم بنت سالم', '22000002', 'admin', 'approved'),
  ('33333333-3333-3333-3333-333333333333', 'زينب بنت محمد', '22000003', 'admin', 'pending'),
  ('44444444-4444-4444-4444-444444444444', 'عائشة بنت سيدي', '22000004', 'admin', 'disabled');

\echo '--- anonymous access must be denied ---'
set role anon;
do $$
begin
  begin
    perform count(*) from public.fund_settings;
    raise exception 'FAIL: anon could read fund_settings';
  exception when insufficient_privilege then
    raise notice 'PASS: anon blocked from fund_settings';
  end;
end $$;
reset role;

\echo '--- pending admin has no financial access ---'
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
do $$
declare v_count int;
begin
  select count(*) into v_count from public.contributions;
  if v_count <> 0 then raise exception 'FAIL: pending admin saw contributions'; end if;
  begin
    perform public.dashboard_data(extract(year from current_date)::smallint, extract(month from current_date)::smallint);
    raise exception 'FAIL: pending admin called dashboard_data';
  exception when others then
    if sqlerrm not like '%not_allowed%' then raise; end if;
  end;
  raise notice 'PASS: pending admin cannot read financial data';
end $$;

\echo '--- disabled admin has no financial access ---'
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', false);
do $$
begin
  begin
    perform public.dashboard_data(extract(year from current_date)::smallint, extract(month from current_date)::smallint);
    raise exception 'FAIL: disabled admin called dashboard_data';
  exception when others then
    if sqlerrm not like '%not_allowed%' then raise; end if;
  end;
  raise notice 'PASS: disabled admin blocked';
end $$;

\echo '--- admin cannot perform owner-only operations ---'
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$
begin
  begin
    perform public.manage_admin('33333333-3333-3333-3333-333333333333', 'approve');
    raise exception 'FAIL: admin approved an account';
  exception when others then
    if sqlerrm not like '%not_allowed%' then raise; end if;
  end;
  begin
    perform public.close_financial_year(true, null);
    raise exception 'FAIL: admin closed the year';
  exception when others then
    if sqlerrm not like '%not_allowed%' then raise; end if;
  end;
  begin
    update public.profiles set role = 'owner' where id = auth.uid();
    raise exception 'FAIL: admin changed own role directly';
  exception when insufficient_privilege then
    null;
  end;
  begin
    update public.fund_settings set community_name = 'hack';
    raise exception 'FAIL: admin updated settings directly';
  exception when insufficient_privilege then
    null;
  end;
  raise notice 'PASS: owner-only operations protected';
end $$;

\echo '--- owner workflows ---'
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into public.members (full_name, phone, joined_at) values
  ('فاطمة بنت عبد الله', '22111111', date_trunc('month', current_date)::date),
  ('مريم بنت الشيخ', '22222222', date_trunc('month', current_date)::date),
  ('سلمى بنت أحمد', '22333333', date_trunc('month', current_date)::date);

do $$
declare
  v_owner uuid := auth.uid();
  v_m1 uuid;
  v_m2 uuid;
  v_m3 uuid;
  v_id uuid;
  v_id2 uuid;
  v_exp uuid;
  v_dash jsonb;
  v_org bigint := (select count(*) from public.members);
begin
  if v_org <> 3 then raise exception 'FAIL: members not inserted'; end if;

  if (select count(*) from public.members where created_by is distinct from v_owner) > 0 then
    raise exception 'FAIL: member created_by was not the acting admin';
  end if;

  select id into v_m1 from public.members where full_name like 'فاطمة%';
  select id into v_m2 from public.members where full_name like 'مريم%';
  select id into v_m3 from public.members where full_name like 'سلمى%';

  if (select count(*) from public.membership_events where event_type = 'joined') <> 3 then
    raise exception 'FAIL: join events missing';
  end if;

  -- two contributions for the same member in the same month
  v_id := public.create_contribution(v_m1, 1000000, extract(month from current_date)::smallint, current_date, 'شطر أول', 'aaaaaaaa-0000-0000-0000-000000000001');
  v_id2 := public.create_contribution(v_m1, 500000, extract(month from current_date)::smallint, current_date, 'شطر ثان', 'aaaaaaaa-0000-0000-0000-000000000002');
  perform public.create_contribution(v_m2, 2000000, extract(month from current_date)::smallint, current_date, null, 'aaaaaaaa-0000-0000-0000-000000000003');

  -- duplicate submission is idempotent
  if public.create_contribution(v_m1, 1000000, extract(month from current_date)::smallint, current_date, 'شطر أول', 'aaaaaaaa-0000-0000-0000-000000000001') <> v_id then
    raise exception 'FAIL: idempotency returned another id';
  end if;
  if (select count(*) from public.contributions) <> 3 then
    raise exception 'FAIL: duplicate contribution was inserted';
  end if;
  if (select sum(amount_minor) from public.contributions where member_id = v_m1) <> 1500000 then
    raise exception 'FAIL: member month sum wrong';
  end if;

  v_dash := public.dashboard_data(extract(year from current_date)::smallint, extract(month from current_date)::smallint);
  if (v_dash->>'total_contributions_minor')::bigint <> 3500000 then
    raise exception 'FAIL: total contributions expected 3500000 got %', v_dash->>'total_contributions_minor';
  end if;
  if (v_dash#>>'{monthly,paid_count}')::int <> 2 then
    raise exception 'FAIL: paid count wrong';
  end if;
  if (v_dash#>>'{monthly,unpaid_count}')::int <> 1 then
    raise exception 'FAIL: unpaid count wrong';
  end if;
  if (v_dash#>>'{monthly,eligible_count}')::int <> 3 then
    raise exception 'FAIL: eligible count wrong';
  end if;
  if (v_dash#>>'{monthly,participation_percent}')::int <> 67 then
    raise exception 'FAIL: participation percent expected 67 got %', v_dash#>>'{monthly,participation_percent}';
  end if;

  -- expense within balance: 3,500,000 -> 3,000,000 = 500,000
  v_exp := public.create_expense('مساعدة أسرة محتاجة', 3000000, current_date, 'حالة إنسانية', 'bbbbbbbb-0000-0000-0000-000000000001');
  v_dash := public.dashboard_data(extract(year from current_date)::smallint, extract(month from current_date)::smallint);
  if (v_dash->>'available_balance_minor')::bigint <> 500000 then
    raise exception 'FAIL: available balance expected 500000 got %', v_dash->>'available_balance_minor';
  end if;

  -- overspending is rejected
  begin
    perform public.create_expense('مساعدة كبيرة', 900000, current_date, null, 'bbbbbbbb-0000-0000-0000-000000000002');
    raise exception 'FAIL: overspending allowed';
  exception when others then
    if sqlerrm not like '%insufficient_funds%' then raise; end if;
  end;

  -- editing an expense re-checks the balance
  begin
    perform public.update_expense(v_exp, 'مساعدة كبيرة', 3600000, current_date, null);
    raise exception 'FAIL: overspending edit allowed';
  exception when others then
    if sqlerrm not like '%insufficient_funds%' then raise; end if;
  end;

  -- correct the expense upward within balance
  perform public.update_expense(v_exp, 'مساعدة أسرة محتاجة', 3200000, current_date, 'تحديث');
  if (public.dashboard_data(extract(year from current_date)::smallint, extract(month from current_date)::smallint)->>'available_balance_minor')::bigint <> 300000 then
    raise exception 'FAIL: balance after expense edit wrong';
  end if;

  -- correct a contribution
  perform public.update_contribution(v_id2, 700000, extract(month from current_date)::smallint, current_date, 'تصحيح');
  if (public.dashboard_data(extract(year from current_date)::smallint, extract(month from current_date)::smallint)->>'total_contributions_minor')::bigint <> 3700000 then
    raise exception 'FAIL: contribution edit not reflected';
  end if;

  -- archive a member: records preserved, not counted as unpaid
  update public.members set is_active = false where id = v_m3;
  v_dash := public.dashboard_data(extract(year from current_date)::smallint, extract(month from current_date)::smallint);
  if (v_dash#>>'{monthly,eligible_count}')::int <> 2 then
    raise exception 'FAIL: archived unpaid member should not be eligible';
  end if;
  if (select count(*) from public.membership_events where event_type = 'archived') <> 1 then
    raise exception 'FAIL: archive event missing';
  end if;
  if (select count(*) from public.contributions) <> 3 then
    raise exception 'FAIL: archiving removed financial records';
  end if;
  update public.members set is_active = true where id = v_m3;

  -- member search data is complete
  if (select count(*) from public.members_overview(extract(year from current_date)::smallint, extract(month from current_date)::smallint)) <> 3 then
    raise exception 'FAIL: members_overview row count';
  end if;

  -- approve pending account, then disable it
  perform public.manage_admin('33333333-3333-3333-3333-333333333333', 'approve');
  if (select status from public.profiles where id = '33333333-3333-3333-3333-333333333333') <> 'approved' then
    raise exception 'FAIL: approval did not apply';
  end if;
  perform public.manage_admin('33333333-3333-3333-3333-333333333333', 'disable');
  if (select status from public.profiles where id = '33333333-3333-3333-3333-333333333333') <> 'disabled' then
    raise exception 'FAIL: disable did not apply';
  end if;

  -- community name (owner)
  perform public.update_community_name('صندوق تكافل النساء');
  if (select community_name from public.fund_settings where id = 1) <> 'صندوق تكافل النساء' then
    raise exception 'FAIL: settings name update';
  end if;

  raise notice 'PASS: owner financial workflows';
end $$;

\echo '--- year close is owner-only and atomic ---'
do $$
declare
  v_before jsonb;
  v_res jsonb;
  v_year smallint := (select active_financial_year from public.fund_settings where id = 1);
  v_balance bigint;
  v_members int := (select count(*) from public.members);
  v_profiles int := (select count(*) from public.profiles);
begin
  v_before := public.dashboard_data(v_year, extract(month from current_date)::smallint);
  v_balance := (v_before->>'available_balance_minor')::bigint;
  if v_balance <> 500000 then raise exception 'FAIL: unexpected pre-close balance %', v_balance; end if;

  begin
    perform public.close_financial_year(false, null);
    raise exception 'FAIL: close without handling note allowed';
  exception when others then
    if sqlerrm not like '%handling_note_required%' then raise; end if;
  end;

  v_res := public.close_financial_year(true, 'ترحيل الرصيد المتبقي');
  if (v_res->>'new_year')::int <> v_year + 1 then raise exception 'FAIL: new year not incremented'; end if;
  if (v_res->>'carried_balance_minor')::bigint <> 500000 then raise exception 'FAIL: carry amount wrong'; end if;
  if (select count(*) from public.contributions) <> 0 then raise exception 'FAIL: contributions not cleared'; end if;
  if (select count(*) from public.expenses) <> 0 then raise exception 'FAIL: expenses not cleared'; end if;
  if (select count(*) from public.members) <> v_members then raise exception 'FAIL: members were deleted'; end if;
  if (select count(*) from public.profiles) <> v_profiles then raise exception 'FAIL: admins were deleted'; end if;
  if (select opening_balance_minor from public.fund_settings where id = 1) <> 500000 then
    raise exception 'FAIL: opening balance not carried';
  end if;
  if (select count(*) from public.audit_logs where action = 'annual_close') <> 1 then
    raise exception 'FAIL: close audit missing';
  end if;

  -- new year starts from the opening balance
  if (select available from (
        select opening_balance_minor + coalesce((select sum(amount_minor) from public.contributions), 0)
          - coalesce((select sum(amount_minor) from public.expenses), 0) as available
        from public.fund_settings where id = 1) s) <> 500000 then
    raise exception 'FAIL: new-year opening balance wrong';
  end if;

  raise notice 'PASS: annual close with carry-over';
end $$;

\echo '--- cross-year records are rejected ---'
do $$
declare
  v_member uuid := (select id from public.members limit 1);
  v_old_year smallint := (select active_financial_year - 1 from public.fund_settings where id = 1);
begin
  begin
    perform public.create_contribution(v_member, 100000, 1::smallint, current_date, null, gen_random_uuid());
    -- new year is active, so this succeeds for month 1 of the new year; now force old year via direct update
    update public.contributions set financial_year = v_old_year where client_request_id is not null;
    raise exception 'FAIL: contribution year was mutable';
  exception when others then
    if sqlerrm not like '%immutable_field%' and sqlerrm not like '%invalid_financial_year%' and sqlerrm not like '%permission denied%' then
      raise;
    end if;
  end;
  raise notice 'PASS: financial year is immutable';
end $$;

\echo '--- owner can see audit log; admin cannot ---'
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$
begin
  if (select count(*) from public.audit_logs) <> 0 then
    raise exception 'FAIL: admin could read audit logs';
  end if;
  raise notice 'PASS: admin audit log hidden';
end $$;

reset role;
select set_config('request.jwt.claim.sub', '', false);
\echo 'ALL SQL TESTS COMPLETED'

\echo '--- private auth RPCs are service-role only ---'
insert into private.admin_credentials (user_id, pin_hash, pin_salt)
values ('11111111-1111-1111-1111-111111111111', 'dummy', 'dummy')
on conflict (user_id) do nothing;

set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$
begin
  begin
    perform public.service_get_credentials('22000001');
    raise exception 'FAIL: authenticated role called a service RPC';
  exception when insufficient_privilege then
    null;
  end;
  raise notice 'PASS: service RPCs hidden from API roles';
end $$;

\echo '--- permanent member deletion (approved admins, owner protected) ---'
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$
declare
  v_member uuid;
  v_contrib uuid;
  v_year smallint := (select active_financial_year from public.fund_settings where id = 1);
begin
  select id into v_member from public.members where full_name like 'سلمى%';
  if v_member is null then raise exception 'FAIL: fixture member missing'; end if;

  v_contrib := public.create_contribution(
    v_member, 700000,
    extract(month from current_date)::smallint, current_date,
    'before deletion', 'aaaaaaaa-0000-0000-0000-0000000000dd');

  perform public.delete_member(v_member);

  if exists (select 1 from public.members where id = v_member) then
    raise exception 'FAIL: member was not deleted';
  end if;
  if not exists (
    select 1 from public.contributions
    where id = v_contrib and member_id is null and financial_year = v_year
  ) then
    raise exception 'FAIL: contribution was not preserved with null member_id';
  end if;
  raise notice 'PASS: approved admin permanently deletes a member, records preserved';
end $$;

-- The original owner's member record cannot be deleted by an admin.
insert into public.members (id, full_name, phone, joined_at)
values ('11111111-1111-1111-1111-111111111111', 'خديجة بنت أحمد', '22000001', current_date)
on conflict (id) do nothing;
do $$
begin
  begin
    perform public.delete_member('11111111-1111-1111-1111-111111111111');
    raise exception 'FAIL: owner member could be deleted';
  exception when others then
    if sqlerrm <> 'cannot_delete_owner' then raise; end if;
  end;
  raise notice 'PASS: owner member protected from deletion';
end $$;
reset role;

-- A pending (unapproved) admin is denied.
set role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', false);
do $$
declare v_member uuid;
begin
  select id into v_member from public.members limit 1;
  begin
    perform public.delete_member(v_member);
    raise exception 'FAIL: pending admin deleted a member';
  exception when others then
    if sqlerrm <> 'not_allowed' then raise; end if;
  end;
  raise notice 'PASS: unapproved admin denied deletion';
end $$;
reset role;

set role service_role;
select set_config('request.jwt.claim.role', 'service_role', false);
do $$
declare
  v_cred jsonb;
  v_res jsonb;
  i int;
begin
  v_cred := public.service_get_credentials('22000001');
  if v_cred is null or (v_cred->>'role') <> 'owner' then
    raise exception 'FAIL: service credential lookup';
  end if;
  for i in 1..5 loop
    v_res := public.service_consume_attempt('test-lock', 5, 900, 900);
    if not (v_res->>'allowed')::boolean then
      raise exception 'FAIL: locked before five attempts';
    end if;
  end loop;
  v_res := public.service_consume_attempt('test-lock', 5, 900, 900);
  if (v_res->>'allowed')::boolean or (v_res->>'retry_after')::int <= 0 then
    raise exception 'FAIL: rate limit did not lock';
  end if;
  if not public.service_has_owner() then raise exception 'FAIL: owner check'; end if;
  perform public.service_clear_attempts(array['test-lock']);
  raise notice 'PASS: service RPCs and rate limiting';
end $$;
reset role;

\echo '--- contribution amount editing (increase/decrease, audit, aggregates) ---'
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$
declare
  v_member uuid;
  v_contrib uuid;
  v_year smallint := (select active_financial_year from public.fund_settings where id = 1);
  v_month smallint := extract(month from current_date)::smallint;
  v_before bigint;
  v_after bigint;
begin
  select id into v_member from public.members where full_name like 'فاطمة%' limit 1;
  if v_member is null then raise exception 'FAIL: fixture member missing'; end if;

  select coalesce(sum(amount_minor), 0) into v_before
  from public.contributions
  where member_id = v_member and financial_year = v_year and contribution_month = v_month;

  -- 2,000 MRU entered (200000 minor), then corrected down to 1,000 MRU.
  v_contrib := public.create_contribution(
    v_member, 200000, v_month, current_date, 'amount to correct',
    'aaaaaaaa-0000-0000-0000-0000000000ee');
  perform public.update_contribution(
    v_contrib, 100000, v_month, current_date, 'corrected down');

  if (select count(*) from public.contributions where id = v_contrib) <> 1 then
    raise exception 'FAIL: edit created a duplicate contribution';
  end if;
  if (select amount_minor from public.contributions where id = v_contrib) <> 100000 then
    raise exception 'FAIL: amount was not decreased in place';
  end if;
  -- audit_logs are owner-readable only; assert as the owner.
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
  if not exists (
    select 1 from public.audit_logs
    where entity_type = 'contributions' and entity_id = v_contrib and action = 'update'
      and administrator_id = '22222222-2222-2222-2222-222222222222'
      and (previous_values ->> 'amount_minor') = '200000'
      and (new_values ->> 'amount_minor') = '100000'
  ) then
    raise exception 'FAIL: decrease was not audit-logged with old/new amounts';
  end if;

  select coalesce(sum(amount_minor), 0) into v_after
  from public.contributions
  where member_id = v_member and financial_year = v_year and contribution_month = v_month;
  if v_after <> v_before + 100000 then
    raise exception 'FAIL: monthly total did not follow the decrease';
  end if;

  -- Increase it above the original: 3,000 MRU (again as the approved admin).
  perform set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
  perform public.update_contribution(
    v_contrib, 300000, v_month, current_date, 'corrected up');
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
  if (select amount_minor from public.contributions where id = v_contrib) <> 300000 then
    raise exception 'FAIL: amount was not increased in place';
  end if;
  if not exists (
    select 1 from public.audit_logs
    where entity_type = 'contributions' and entity_id = v_contrib and action = 'update'
      and (previous_values ->> 'amount_minor') = '100000'
      and (new_values ->> 'amount_minor') = '300000'
  ) then
    raise exception 'FAIL: increase was not audit-logged with old/new amounts';
  end if;

  select coalesce(sum(amount_minor), 0) into v_after
  from public.contributions
  where member_id = v_member and financial_year = v_year and contribution_month = v_month;
  if v_after <> v_before + 300000 then
    raise exception 'FAIL: monthly total did not follow the increase';
  end if;

  raise notice 'PASS: contribution edited in place both ways, audit-logged, totals updated';
end $$;
reset role;

\echo '--- duplicate member name/phone prevention ---'
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$
declare
  v_member uuid;
begin
  select id into v_member from public.members where full_name like 'فاطمة%' limit 1;

  -- Same name with different whitespace.
  begin
    insert into public.members (full_name, phone, joined_at)
    values ('فاطمة  بنت   عبد الله', '22999991', current_date);
    raise exception 'FAIL: whitespace-duplicate name accepted';
  exception when unique_violation then null;
  end;

  -- Same name with Arabic letter variants (ه/ة and ا/أ).
  begin
    insert into public.members (full_name, phone, joined_at)
    values ('فاطمه بنت عبد الله', '22999992', current_date);
    raise exception 'FAIL: Arabic-variant duplicate name accepted';
  exception when unique_violation then null;
  end;

  -- Same phone digits as an existing member.
  begin
    insert into public.members (full_name, phone, joined_at)
    values ('شخص جديد كليا', (select phone from public.members where id = v_member), current_date);
    raise exception 'FAIL: duplicate phone accepted';
  exception when unique_violation then null;
  end;

  -- Editing a member keeping their own name/phone is allowed.
  update public.members
  set full_name = 'فاطمة بنت عبد الله',
      phone = (select phone from public.members where id = v_member)
  where id = v_member;

  raise notice 'PASS: duplicate normalized names/phones rejected, self-edit allowed';
end $$;
reset role;

\echo '--- advance contributions and annual closing ---'
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$
declare
  v_member uuid;
  v_adv uuid;
  v_year smallint := (select active_financial_year from public.fund_settings where id = 1);
  v_next smallint := v_year + 1;
  v_contrib_year bigint;
  v_advance bigint;
  v_available bigint;
  v_opening bigint := (select opening_balance_minor from public.fund_settings where id = 1);
  v_closed_contrib bigint;
  v_expected_carry bigint;
  v_cash_before bigint;
  v_dash jsonb;
begin
  select id into v_member from public.members where full_name like 'فاطمة%' limit 1;

  -- Advance payment for January of next year, paid on the current date.
  v_adv := public.create_contribution(
    v_member, 100000::bigint, 1::smallint, current_date, 'advance january',
    'aaaaaaaa-0000-0000-0000-0000000000aa', v_next);
  if (select financial_year from public.contributions where id = v_adv) <> v_next
     or (select contribution_month from public.contributions where id = v_adv) <> 1 then
    raise exception 'FAIL: advance contribution not allocated to next year';
  end if;

  -- Global total includes ALL stored contributions (advance included, once);
  -- the advance figure is an informational subset of it.
  v_dash := public.dashboard_data(v_year, extract(month from current_date)::smallint);
  select coalesce(sum(amount_minor), 0) into v_contrib_year
  from public.contributions;
  if (v_dash ->> 'total_contributions_minor')::bigint <> v_contrib_year then
    raise exception 'FAIL: global total does not include every stored contribution';
  end if;
  if (v_dash ->> 'advance_contributions_minor')::bigint <> 100000 then
    raise exception 'FAIL: advance subset amount wrong';
  end if;
  if (v_dash ->> 'available_balance_minor')::bigint
     <> v_opening + v_contrib_year
        - (select coalesce(sum(amount_minor), 0) from public.expenses) then
    raise exception 'FAIL: available balance is not opening + all contributions - all expenses';
  end if;
  v_cash_before := (v_dash ->> 'available_balance_minor')::bigint;

  -- Next-year view: global total/cash are unchanged; the monthly block is
  -- scoped to the viewed year/month (January of next year = the advance).
  v_dash := public.dashboard_data(v_next, 1::smallint);
  if (v_dash ->> 'total_contributions_minor')::bigint <> v_contrib_year
     or ((v_dash -> 'monthly') ->> 'contributions_minor')::bigint <> 100000
     or (v_dash ->> 'available_balance_minor')::bigint <> v_cash_before then
    raise exception 'FAIL: next-year view totals/cash inconsistent';
  end if;

  -- Editing an advance contribution works; moving its allocated year is rejected.
  perform public.update_contribution(v_adv, 150000::bigint, 1::smallint, current_date, 'advance corrected', v_next);
  if (select amount_minor from public.contributions where id = v_adv) <> 150000 then
    raise exception 'FAIL: advance contribution edit not applied';
  end if;
  begin
    perform public.update_contribution(v_adv, 150000::bigint, 1::smallint, current_date, 'move year', v_year);
    raise exception 'FAIL: allocated year change accepted';
  exception when others then
    if sqlerrm <> 'invalid_financial_year' then raise; end if;
  end;

  -- Invalid target years are rejected (beyond next year).
  begin
    perform public.create_contribution(
      v_member, 1000::bigint, 1::smallint, current_date, 'too far',
      'aaaaaaaa-0000-0000-0000-0000000000ab', (v_next + 1)::smallint);
    raise exception 'FAIL: contribution beyond next year accepted';
  exception when others then
    if sqlerrm <> 'invalid_financial_year' then raise; end if;
  end;

  select coalesce(sum(amount_minor), 0) into v_advance
  from public.contributions where financial_year = v_next;
  select coalesce(sum(amount_minor), 0) into v_closed_contrib
  from public.contributions where financial_year = v_year;
  v_expected_carry := v_opening + v_closed_contrib
    - (select coalesce(sum(amount_minor), 0) from public.expenses where financial_year = v_year);
  v_cash_before := v_expected_carry + v_advance;

  -- Close the year as owner: advance rows must survive and join the new year.
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
  perform public.close_financial_year(true);

  if (select active_financial_year from public.fund_settings where id = 1) <> v_next then
    raise exception 'FAIL: financial year did not advance';
  end if;
  if (select opening_balance_minor from public.fund_settings where id = 1) <> v_expected_carry then
    raise exception 'FAIL: carried balance double-counts advance payments';
  end if;
  if (select count(*) from public.contributions where id = v_adv) <> 1
     or (select financial_year from public.contributions where id = v_adv) <> v_next then
    raise exception 'FAIL: advance contribution did not survive annual closing';
  end if;

  v_dash := public.dashboard_data(v_next, 1::smallint);
  if (v_dash ->> 'total_contributions_minor')::bigint <> v_advance
     or (v_dash ->> 'available_balance_minor')::bigint <> v_cash_before then
    raise exception 'FAIL: post-close totals double-count or lose advance cash';
  end if;

  raise notice 'PASS: advance contributions tracked separately, survive closing, never double-counted';
end $$;
reset role;

\echo '--- administrator registration linking to existing member ---'
insert into auth.users (id, email) values
  ('55555555-5555-5555-5555-555555555555', 'linkme@local.test'),
  ('66666666-6666-6666-6666-666666666666', 'fresh@local.test'),
  ('77777777-7777-7777-7777-777777777777', 'dupe@local.test');

-- A pending registration whose phone already belongs to an existing member
-- (entered under a different name), and one with no existing member.
insert into public.profiles (id, full_name, phone, role, status)
values
  ('55555555-5555-5555-5555-555555555555', 'اسم مختلف كليا', '22111111', 'admin', 'pending'),
  ('66666666-6666-6666-6666-666666666666', 'مسؤولة جديدة', '22999998', 'admin', 'pending');

do $$
declare
  v_member uuid := (select id from public.members where full_name like 'فاطمة%' limit 1);
  v_count int;
  v_sum bigint;
begin
  if v_member is null then raise exception 'FAIL: fixture member missing'; end if;

  -- Pending accounts have no administrator access.
  perform set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', false);
  if public.is_approved_admin() then
    raise exception 'FAIL: pending registration already has admin access';
  end if;

  select count(*) into v_count from public.members;
  select coalesce(sum(amount_minor), 0) into v_sum from public.contributions where member_id = v_member;

  -- Owner approves: must link to the existing member, never duplicate it.
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
  perform public.manage_admin('55555555-5555-5555-5555-555555555555', 'approve');

  if (select count(*) from public.members) <> v_count then
    raise exception 'FAIL: approval created a duplicate member for the same phone';
  end if;
  if (select member_id from public.profiles where id = '55555555-5555-5555-5555-555555555555') <> v_member then
    raise exception 'FAIL: approved admin not linked to the existing member record';
  end if;
  if (select full_name from public.members where id = v_member) <> 'فاطمة بنت عبد الله'
     or (select phone from public.members where id = v_member) <> '22111111' then
    raise exception 'FAIL: existing member identity was overwritten by registration data';
  end if;
  if (select coalesce(sum(amount_minor), 0) from public.contributions where member_id = v_member) <> v_sum then
    raise exception 'FAIL: contribution history changed by linking';
  end if;

  -- No existing member: approval creates exactly one, linked self-consistently.
  perform public.manage_admin('66666666-6666-6666-6666-666666666666', 'approve');
  if (select count(*) from public.members) <> v_count + 1 then
    raise exception 'FAIL: approval for new phone did not create exactly one member';
  end if;
  if (select member_id from public.profiles where id = '66666666-6666-6666-6666-666666666666')
     <> '66666666-6666-6666-6666-666666666666' then
    raise exception 'FAIL: new admin member not self-linked';
  end if;

  raise notice 'PASS: approved admin linked to existing member (history preserved), no duplicates';
end $$;

-- Duplicate administrator phone registration is rejected by the unique
-- constraint and never overwrites the existing account.
do $$
begin
  begin
    insert into public.profiles (id, full_name, phone, role, status)
    values ('77777777-7777-7777-7777-777777777777', 'نسخة مكررة', '22000002', 'admin', 'pending');
    raise exception 'FAIL: duplicate admin phone accepted';
  exception when unique_violation then null;
  end;
  if (select count(*) from public.profiles where phone = '22000002') <> 1 then
    raise exception 'FAIL: duplicate admin registration overwrote the existing account';
  end if;
  raise notice 'PASS: duplicate administrator phone rejected without overwrite';
end $$;
reset role;
