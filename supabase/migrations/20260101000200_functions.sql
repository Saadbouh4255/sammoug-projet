-- =============================================================================
-- صندوق التكافل — 02: الدوال، المشغلات، وعمليات الأمان المالية
-- Sandouq Takaful — functions, triggers and atomic financial operations
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.is_approved_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.status = 'approved'
      and p.role in ('owner', 'admin')
  );
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.status = 'approved'
      and p.role = 'owner'
  );
$$;

-- -----------------------------------------------------------------------------
-- Audit triggers — financial operations and security changes only
-- -----------------------------------------------------------------------------
create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_action text;
begin
  if tg_op = 'INSERT' then
    v_action := 'create';
    insert into public.audit_logs (administrator_id, action, entity_type, entity_id, new_values)
    values (coalesce(v_actor, new.created_by), v_action, tg_table_name, new.id, to_jsonb(new));
    return new;
  elsif tg_op = 'UPDATE' then
    v_action := 'update';
    insert into public.audit_logs (administrator_id, action, entity_type, entity_id, previous_values, new_values)
    values (coalesce(v_actor, new.created_by), v_action, tg_table_name, new.id, to_jsonb(old), to_jsonb(new));
    return new;
  else
    v_action := 'delete';
    insert into public.audit_logs (administrator_id, action, entity_type, entity_id, previous_values)
    values (coalesce(v_actor, old.created_by), v_action, tg_table_name, old.id, to_jsonb(old));
    return old;
  end if;
end;
$$;

-- Keep authorship and financial year immutable on financial records.
create or replace function public.guard_financial_update()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.created_by is distinct from old.created_by
     or new.financial_year is distinct from old.financial_year then
    raise exception 'immutable_field';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Every financial write takes a lock on the singleton settings row.
-- The annual reset also locks this row, so writes cannot interleave with a reset.
create or replace function public.enforce_active_year()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_settings public.fund_settings%rowtype;
begin
  select * into v_settings
  from public.fund_settings
  where id = 1
  for update;

  if v_settings.reset_in_progress then
    raise exception 'reset_in_progress';
  end if;

  if new.financial_year is distinct from v_settings.active_financial_year then
    raise exception 'invalid_financial_year';
  end if;

  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Member triggers
-- -----------------------------------------------------------------------------
create or replace function public.member_created_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.membership_events (member_id, event_type, effective_date, created_by)
  values (new.id, 'joined', new.joined_at, coalesce(auth.uid(), new.created_by));
  return new;
end;
$$;

create or replace function public.member_status_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.is_active is distinct from old.is_active then
    insert into public.membership_events (member_id, event_type, effective_date, created_by)
    values (
      new.id,
      case when new.is_active then 'restored' else 'archived' end,
      current_date,
      coalesce(auth.uid(), new.created_by)
    );
  end if;
  return new;
end;
$$;

create or replace function public.guard_member_update()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Aggregate reads
-- -----------------------------------------------------------------------------
create or replace function public.dashboard_data(p_year smallint, p_month smallint)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_settings public.fund_settings%rowtype;
  v_month_end date;
  v_contrib bigint;
  v_exp bigint;
  v_available bigint;
  v_month_contrib bigint;
  v_month_exp bigint;
  v_month_exp_count integer;
  v_eligible integer;
  v_paid integer;
  v_recent jsonb;
  v_active_members integer;
begin
  if not public.is_approved_admin() then
    raise exception 'not_allowed';
  end if;

  select * into v_settings from public.fund_settings where id = 1;

  if p_year is distinct from v_settings.active_financial_year then
    raise exception 'invalid_financial_year';
  end if;
  if p_month is null or p_month not between 1 and 12 then
    raise exception 'invalid_month';
  end if;

  v_month_end := (date_trunc('month', make_date(p_year, p_month, 1)) + interval '1 month - 1 day')::date;

  select coalesce(sum(amount_minor), 0) into v_contrib
  from public.contributions where financial_year = p_year;

  select coalesce(sum(amount_minor), 0) into v_exp
  from public.expenses where financial_year = p_year;

  v_available := v_settings.opening_balance_minor + v_contrib - v_exp;

  select coalesce(sum(amount_minor), 0) into v_month_contrib
  from public.contributions
  where financial_year = p_year and contribution_month = p_month;

  select coalesce(sum(amount_minor), 0), count(*) into v_month_exp, v_month_exp_count
  from public.expenses
  where financial_year = p_year
    and expense_date >= (date_trunc('month', make_date(p_year, p_month, 1)))::date
    and expense_date <= v_month_end;

  select count(*) into v_eligible
  from public.members m
  where m.joined_at <= v_month_end
    and (
      m.is_active
      or exists (
        select 1 from public.contributions c
        where c.member_id = m.id
          and c.financial_year = p_year
          and c.contribution_month = p_month
      )
    );

  select count(distinct c.member_id) into v_paid
  from public.contributions c
  where c.financial_year = p_year and c.contribution_month = p_month;

  select count(*) into v_active_members from public.members where is_active;

  select coalesce(jsonb_agg(x.item), '[]'::jsonb) into v_recent
  from (
    select
      c.created_at as ordered_at,
      jsonb_build_object(
        'kind', 'contribution',
        'id', c.id,
        'title', m.full_name,
        'amount_minor', c.amount_minor,
        'date', c.payment_date,
        'created_at', c.created_at,
        'actor', p.full_name,
        'month', c.contribution_month
      ) as item
    from public.contributions c
    join public.members m on m.id = c.member_id
    left join public.profiles p on p.id = c.created_by
    where c.financial_year = p_year

    union all

    select
      e.created_at as ordered_at,
      jsonb_build_object(
        'kind', 'expense',
        'id', e.id,
        'title', e.title,
        'amount_minor', e.amount_minor,
        'date', e.expense_date,
        'created_at', e.created_at,
        'actor', p.full_name,
        'month', extract(month from e.expense_date)::int
      ) as item
    from public.expenses e
    left join public.profiles p on p.id = e.created_by
    where e.financial_year = p_year

    order by ordered_at desc
    limit 8
  ) x;

  return jsonb_build_object(
    'community_name', v_settings.community_name,
    'currency', v_settings.currency,
    'active_financial_year', v_settings.active_financial_year,
    'month', p_month,
    'opening_balance_minor', v_settings.opening_balance_minor,
    'total_contributions_minor', v_contrib,
    'total_expenses_minor', v_exp,
    'available_balance_minor', v_available,
    'active_members_count', v_active_members,
    'monthly', jsonb_build_object(
      'eligible_count', v_eligible,
      'paid_count', v_paid,
      'unpaid_count', greatest(v_eligible - v_paid, 0),
      'contributions_minor', v_month_contrib,
      'expenses_minor', v_month_exp,
      'expense_count', v_month_exp_count,
      'participation_percent', case when v_eligible = 0 then 0
        else round((v_paid::numeric * 100) / v_eligible)::int end
    ),
    'recent', v_recent
  );
end;
$$;

create or replace function public.members_overview(p_year smallint, p_month smallint)
returns table (
  id uuid,
  full_name text,
  phone text,
  notes text,
  joined_at date,
  is_active boolean,
  paid_minor bigint,
  payment_count integer,
  is_eligible boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_settings public.fund_settings%rowtype;
  v_month_end date;
begin
  if not public.is_approved_admin() then
    raise exception 'not_allowed';
  end if;

  select * into v_settings from public.fund_settings fs where fs.id = 1;

  if p_year is distinct from v_settings.active_financial_year then
    raise exception 'invalid_financial_year';
  end if;
  if p_month is null or p_month not between 1 and 12 then
    raise exception 'invalid_month';
  end if;

  v_month_end := (date_trunc('month', make_date(p_year, p_month, 1)) + interval '1 month - 1 day')::date;

  return query
    select
      m.id,
      m.full_name,
      m.phone,
      m.notes,
      m.joined_at,
      m.is_active,
      coalesce(sum(c.amount_minor), 0)::bigint as paid_minor,
      count(c.id)::integer as payment_count,
      (m.joined_at <= v_month_end and (m.is_active or count(c.id) > 0)) as is_eligible
    from public.members m
    left join public.contributions c
      on c.member_id = m.id
      and c.financial_year = p_year
      and c.contribution_month = p_month
    group by m.id
    order by m.is_active desc, m.full_name asc;
end;
$$;

-- -----------------------------------------------------------------------------
-- Contributions — atomic, idempotent, audited
-- -----------------------------------------------------------------------------
create or replace function public.create_contribution(
  p_member_id uuid,
  p_amount_minor bigint,
  p_month smallint,
  p_payment_date date,
  p_notes text,
  p_client_request_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_settings public.fund_settings%rowtype;
  v_request uuid := coalesce(p_client_request_id, gen_random_uuid());
  v_id uuid;
  v_joined date;
  v_month_end date;
begin
  if not public.is_approved_admin() then
    raise exception 'not_allowed';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor > 100000000000 then
    raise exception 'invalid_amount';
  end if;
  if p_month is null or p_month not between 1 and 12 then
    raise exception 'invalid_month';
  end if;

  select * into v_settings from public.fund_settings where id = 1 for update;
  if v_settings.reset_in_progress then
    raise exception 'reset_in_progress';
  end if;

  v_month_end := (date_trunc('month', make_date(v_settings.active_financial_year, p_month, 1)) + interval '1 month - 1 day')::date;

  select joined_at into v_joined from public.members where id = p_member_id;
  if not found then
    raise exception 'member_not_found';
  end if;
  if v_joined > v_month_end then
    raise exception 'joined_after_month';
  end if;

  insert into public.contributions (
    member_id, amount_minor, contribution_month, financial_year,
    payment_date, notes, created_by, client_request_id
  )
  values (
    p_member_id, p_amount_minor, p_month, v_settings.active_financial_year,
    coalesce(p_payment_date, current_date), nullif(btrim(p_notes), ''), auth.uid(), v_request
  )
  on conflict (client_request_id) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.contributions where client_request_id = v_request;
  end if;

  return v_id;
end;
$$;

create or replace function public.update_contribution(
  p_id uuid,
  p_amount_minor bigint,
  p_month smallint,
  p_payment_date date,
  p_notes text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_settings public.fund_settings%rowtype;
  v_row public.contributions%rowtype;
  v_joined date;
  v_month_end date;
begin
  if not public.is_approved_admin() then
    raise exception 'not_allowed';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor > 100000000000 then
    raise exception 'invalid_amount';
  end if;
  if p_month is null or p_month not between 1 and 12 then
    raise exception 'invalid_month';
  end if;

  select * into v_settings from public.fund_settings where id = 1 for update;
  if v_settings.reset_in_progress then
    raise exception 'reset_in_progress';
  end if;

  select * into v_row from public.contributions where id = p_id for update;
  if not found then
    raise exception 'contribution_not_found';
  end if;
  if v_row.financial_year is distinct from v_settings.active_financial_year then
    raise exception 'invalid_financial_year';
  end if;

  v_month_end := (date_trunc('month', make_date(v_settings.active_financial_year, p_month, 1)) + interval '1 month - 1 day')::date;
  select joined_at into v_joined from public.members where id = v_row.member_id;
  if v_joined > v_month_end then
    raise exception 'joined_after_month';
  end if;

  update public.contributions
  set amount_minor = p_amount_minor,
      contribution_month = p_month,
      payment_date = coalesce(p_payment_date, payment_date),
      notes = nullif(btrim(p_notes), '')
  where id = p_id;
end;
$$;

create or replace function public.delete_contribution(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_settings public.fund_settings%rowtype;
  v_row public.contributions%rowtype;
begin
  if not public.is_approved_admin() then
    raise exception 'not_allowed';
  end if;

  select * into v_settings from public.fund_settings where id = 1 for update;
  if v_settings.reset_in_progress then
    raise exception 'reset_in_progress';
  end if;

  select * into v_row from public.contributions where id = p_id for update;
  if not found then
    raise exception 'contribution_not_found';
  end if;
  if v_row.financial_year is distinct from v_settings.active_financial_year then
    raise exception 'invalid_financial_year';
  end if;

  delete from public.contributions where id = p_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Expenses — atomic balance enforcement (no overspending, even concurrently)
-- -----------------------------------------------------------------------------
create or replace function public.create_expense(
  p_title text,
  p_amount_minor bigint,
  p_expense_date date,
  p_notes text,
  p_client_request_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_settings public.fund_settings%rowtype;
  v_request uuid := coalesce(p_client_request_id, gen_random_uuid());
  v_contrib bigint;
  v_exp bigint;
  v_available bigint;
  v_id uuid;
begin
  if not public.is_approved_admin() then
    raise exception 'not_allowed';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor > 100000000000 then
    raise exception 'invalid_amount';
  end if;
  if p_title is null or char_length(btrim(p_title)) < 2 then
    raise exception 'invalid_title';
  end if;

  select * into v_settings from public.fund_settings where id = 1 for update;
  if v_settings.reset_in_progress then
    raise exception 'reset_in_progress';
  end if;

  select coalesce(sum(amount_minor), 0) into v_contrib
  from public.contributions where financial_year = v_settings.active_financial_year;

  select coalesce(sum(amount_minor), 0) into v_exp
  from public.expenses where financial_year = v_settings.active_financial_year;

  v_available := v_settings.opening_balance_minor + v_contrib - v_exp;

  if p_amount_minor > v_available then
    raise exception 'insufficient_funds';
  end if;

  insert into public.expenses (
    title, amount_minor, expense_date, financial_year, notes, created_by, client_request_id
  )
  values (
    btrim(p_title), p_amount_minor, coalesce(p_expense_date, current_date),
    v_settings.active_financial_year, nullif(btrim(p_notes), ''), auth.uid(), v_request
  )
  on conflict (client_request_id) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.expenses where client_request_id = v_request;
  end if;

  return v_id;
end;
$$;

create or replace function public.update_expense(
  p_id uuid,
  p_title text,
  p_amount_minor bigint,
  p_expense_date date,
  p_notes text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_settings public.fund_settings%rowtype;
  v_row public.expenses%rowtype;
  v_contrib bigint;
  v_exp bigint;
  v_available bigint;
begin
  if not public.is_approved_admin() then
    raise exception 'not_allowed';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor > 100000000000 then
    raise exception 'invalid_amount';
  end if;
  if p_title is null or char_length(btrim(p_title)) < 2 then
    raise exception 'invalid_title';
  end if;

  select * into v_settings from public.fund_settings where id = 1 for update;
  if v_settings.reset_in_progress then
    raise exception 'reset_in_progress';
  end if;

  select * into v_row from public.expenses where id = p_id for update;
  if not found then
    raise exception 'expense_not_found';
  end if;
  if v_row.financial_year is distinct from v_settings.active_financial_year then
    raise exception 'invalid_financial_year';
  end if;

  select coalesce(sum(amount_minor), 0) into v_contrib
  from public.contributions where financial_year = v_settings.active_financial_year;

  select coalesce(sum(amount_minor), 0) into v_exp
  from public.expenses
  where financial_year = v_settings.active_financial_year and id <> p_id;

  v_available := v_settings.opening_balance_minor + v_contrib - v_exp;

  if p_amount_minor > v_available then
    raise exception 'insufficient_funds';
  end if;

  update public.expenses
  set title = btrim(p_title),
      amount_minor = p_amount_minor,
      expense_date = coalesce(p_expense_date, expense_date),
      notes = nullif(btrim(p_notes), '')
  where id = p_id;
end;
$$;

create or replace function public.delete_expense(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_settings public.fund_settings%rowtype;
  v_row public.expenses%rowtype;
begin
  if not public.is_approved_admin() then
    raise exception 'not_allowed';
  end if;

  select * into v_settings from public.fund_settings where id = 1 for update;
  if v_settings.reset_in_progress then
    raise exception 'reset_in_progress';
  end if;

  select * into v_row from public.expenses where id = p_id for update;
  if not found then
    raise exception 'expense_not_found';
  end if;
  if v_row.financial_year is distinct from v_settings.active_financial_year then
    raise exception 'invalid_financial_year';
  end if;

  delete from public.expenses where id = p_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Owner operations
-- -----------------------------------------------------------------------------
create or replace function public.update_community_name(p_name text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old text;
  v_new text := btrim(p_name);
begin
  if not public.is_owner() then
    raise exception 'not_allowed';
  end if;
  if v_new is null or char_length(v_new) not between 2 and 60 then
    raise exception 'invalid_name';
  end if;

  select community_name into v_old from public.fund_settings where id = 1 for update;
  update public.fund_settings set community_name = v_new, updated_at = now() where id = 1;

  insert into public.audit_logs (administrator_id, action, entity_type, entity_id, previous_values, new_values)
  values (auth.uid(), 'update_settings', 'fund_settings', null,
          jsonb_build_object('community_name', v_old),
          jsonb_build_object('community_name', v_new));
end;
$$;

create or replace function public.manage_admin(p_user_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_target public.profiles%rowtype;
  v_old jsonb;
  v_member_uuid uuid;
begin
  if not public.is_owner() then
    raise exception 'not_allowed';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'cannot_modify_self';
  end if;
  if p_action not in ('approve', 'reject', 'disable', 'restore') then
    raise exception 'invalid_action';
  end if;

  select * into v_target from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'admin_not_found';
  end if;

  -- Owner accounts are protected: demote first through set_admin_role.
  if v_target.role = 'owner' and p_action in ('disable', 'reject') then
    raise exception 'cannot_modify_owner';
  end if;

  v_old := jsonb_build_object('status', v_target.status, 'role', v_target.role);

  update public.profiles
  set status = case p_action
                 when 'approve' then 'approved'::public.account_status
                 when 'restore' then 'approved'::public.account_status
                 when 'reject' then 'rejected'::public.account_status
                 else 'disabled'::public.account_status
               end,
      updated_at = now()
  where id = p_user_id;

  insert into public.audit_logs (administrator_id, action, entity_type, entity_id, previous_values, new_values)
  values (
    auth.uid(),
    'admin_' || p_action,
    'profile',
    p_user_id,
    v_old,
    (select jsonb_build_object('status', status, 'role', role) from public.profiles where id = p_user_id)
  );

  -- Ensure approved administrators have a fund member record so they can contribute.
  if p_action in ('approve', 'restore') then
    select id into v_member_uuid
    from public.members
    where id = p_user_id;
    if not found then
      insert into public.members (id, full_name, phone, is_active, joined_at)
      values (p_user_id, v_target.full_name, v_target.phone, true, current_date);
    end if;
  end if;
end;
$$;

create or replace function public.set_admin_role(p_user_id uuid, p_role public.admin_role)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_target public.profiles%rowtype;
  v_owner_count integer;
begin
  if not public.is_owner() then
    raise exception 'not_allowed';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'cannot_modify_self';
  end if;

  select * into v_target from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'admin_not_found';
  end if;

  if v_target.role = 'owner' and p_role = 'admin' then
    select count(*) into v_owner_count
    from public.profiles
    where role = 'owner' and status = 'approved' and id <> p_user_id;
    if v_owner_count = 0 then
      raise exception 'last_owner';
    end if;
  end if;

  update public.profiles
  set role = p_role, updated_at = now()
  where id = p_user_id;

  insert into public.audit_logs (administrator_id, action, entity_type, entity_id, previous_values, new_values)
  values (
    auth.uid(),
    'admin_role_change',
    'profile',
    p_user_id,
    jsonb_build_object('role', v_target.role),
    jsonb_build_object('role', p_role)
  );
end;
$$;

-- Annual close: single atomic transaction, owner only.
create or replace function public.close_financial_year(
  p_carry_balance boolean,
  p_handling_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_settings public.fund_settings%rowtype;
  v_contrib bigint;
  v_exp bigint;
  v_balance bigint;
  v_closed_year smallint;
  v_new_year smallint;
  v_carried bigint;
  v_note text := nullif(btrim(p_handling_note), '');
begin
  if not public.is_owner() then
    raise exception 'not_allowed';
  end if;
  if p_carry_balance is null then
    raise exception 'carry_decision_required';
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    raise exception 'invalid_note';
  end if;

  select * into v_settings from public.fund_settings where id = 1 for update;
  if v_settings.reset_in_progress then
    raise exception 'reset_in_progress';
  end if;

  v_closed_year := v_settings.active_financial_year;
  v_new_year := v_closed_year + 1;

  select coalesce(sum(amount_minor), 0) into v_contrib
  from public.contributions where financial_year = v_closed_year;

  select coalesce(sum(amount_minor), 0) into v_exp
  from public.expenses where financial_year = v_closed_year;

  v_balance := v_settings.opening_balance_minor + v_contrib - v_exp;

  if not p_carry_balance and v_balance <> 0 and v_note is null then
    raise exception 'handling_note_required';
  end if;

  v_carried := case when p_carry_balance then v_balance else 0 end;

  update public.fund_settings set reset_in_progress = true where id = 1;

  -- Remove the year's financial records. Their audit rows are removed below,
  -- then one summary audit entry is kept for the reset itself.
  delete from public.contributions where financial_year = v_closed_year;
  delete from public.expenses where financial_year = v_closed_year;
  delete from public.audit_logs;

  update public.fund_settings
  set active_financial_year = v_new_year,
      opening_balance_minor = v_carried,
      reset_in_progress = false,
      updated_at = now()
  where id = 1;

  insert into public.audit_logs (administrator_id, action, entity_type, previous_values, new_values)
  values (
    auth.uid(),
    'annual_close',
    'fund_settings',
    jsonb_build_object(
      'closed_year', v_closed_year,
      'total_contributions_minor', v_contrib,
      'total_expenses_minor', v_exp,
      'closing_balance_minor', v_balance,
      'opening_balance_minor', v_settings.opening_balance_minor
    ),
    jsonb_build_object(
      'new_year', v_new_year,
      'carried_balance_minor', v_carried,
      'handling_note', v_note
    )
  );

  return jsonb_build_object(
    'closed_year', v_closed_year,
    'new_year', v_new_year,
    'total_contributions_minor', v_contrib,
    'total_expenses_minor', v_exp,
    'closing_balance_minor', v_balance,
    'carried_balance_minor', v_carried,
    'opening_balance_minor', v_carried
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Private PIN authentication helpers (service-role only)
-- -----------------------------------------------------------------------------
create or replace function private.register_pin_failure(
  p_user_id uuid,
  p_max_attempts integer default 5,
  p_lock_minutes integer default 15
)
returns jsonb
language plpgsql
security definer
set search_path = private, pg_temp
as $$
declare
  v_failed integer;
  v_locked timestamptz;
begin
  update private.admin_credentials
  set failed_attempts = failed_attempts + 1,
      locked_until = case
        when failed_attempts + 1 >= p_max_attempts
          then now() + make_interval(mins => p_lock_minutes)
        else locked_until
      end
  where user_id = p_user_id
  returning failed_attempts, locked_until into v_failed, v_locked;

  return jsonb_build_object('failed_attempts', coalesce(v_failed, 0), 'locked_until', v_locked);
end;
$$;

create or replace function private.clear_pin_failures(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = private, pg_temp
as $$
begin
  update private.admin_credentials
  set failed_attempts = 0,
      locked_until = null,
      last_login_at = now()
  where user_id = p_user_id;
end;
$$;

create or replace function private.consume_attempt(
  p_key text,
  p_max_attempts integer default 5,
  p_window_seconds integer default 900,
  p_lock_seconds integer default 900
)
returns jsonb
language plpgsql
security definer
set search_path = private, pg_temp
as $$
declare
  v_row private.auth_rate_limits%rowtype;
begin
  insert into private.auth_rate_limits as rl (key) values (p_key)
  on conflict (key) do nothing;

  select * into v_row from private.auth_rate_limits where key = p_key for update;

  if v_row.locked_until is not null and v_row.locked_until > now() then
    return jsonb_build_object(
      'allowed', false,
      'retry_after', ceil(extract(epoch from (v_row.locked_until - now())))::integer
    );
  end if;

  if v_row.window_started_at <= now() - make_interval(secs => p_window_seconds) then
    v_row.attempts := 0;
    v_row.window_started_at := now();
  end if;

  v_row.attempts := v_row.attempts + 1;
  v_row.locked_until := null;

  if v_row.attempts > p_max_attempts then
    v_row.locked_until := now() + make_interval(secs => p_lock_seconds);
  end if;

  update private.auth_rate_limits
  set attempts = v_row.attempts,
      window_started_at = v_row.window_started_at,
      locked_until = v_row.locked_until
  where key = p_key;

  return jsonb_build_object(
    'allowed', v_row.attempts <= p_max_attempts,
    'retry_after', case
      when v_row.locked_until is not null
        then ceil(extract(epoch from (v_row.locked_until - now())))::integer
      else 0
    end
  );
end;
$$;

create or replace function private.clear_attempts(p_keys text[])
returns void
language plpgsql
security definer
set search_path = private, pg_temp
as $$
begin
  delete from private.auth_rate_limits where key = any (p_keys);
end;
$$;

create or replace function private.set_reset_code(
  p_user_id uuid,
  p_code_hash text,
  p_expires_at timestamptz
)
returns void
language sql
security definer
set search_path = private, pg_temp
as $$
  update private.admin_credentials
  set reset_code_hash = p_code_hash,
      reset_code_expires_at = p_expires_at
  where user_id = p_user_id;
$$;

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------
drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists fund_settings_updated_at on public.fund_settings;
create trigger fund_settings_updated_at before update on public.fund_settings
for each row execute function public.set_updated_at();

drop trigger if exists members_updated_at on public.members;
create trigger members_updated_at before update on public.members
for each row execute function public.guard_member_update();

drop trigger if exists members_created_event on public.members;
create trigger members_created_event after insert on public.members
for each row execute function public.member_created_event();

drop trigger if exists members_status_event on public.members;
create trigger members_status_event after update of is_active on public.members
for each row execute function public.member_status_event();

drop trigger if exists contributions_enforce_year on public.contributions;
create trigger contributions_enforce_year before insert or update on public.contributions
for each row execute function public.enforce_active_year();

drop trigger if exists contributions_guard_update on public.contributions;
create trigger contributions_guard_update before update on public.contributions
for each row execute function public.guard_financial_update();

drop trigger if exists contributions_audit on public.contributions;
create trigger contributions_audit after insert or update or delete on public.contributions
for each row execute function public.audit_row_change();

drop trigger if exists expenses_enforce_year on public.expenses;
create trigger expenses_enforce_year before insert or update on public.expenses
for each row execute function public.enforce_active_year();

drop trigger if exists expenses_guard_update on public.expenses;
create trigger expenses_guard_update before update on public.expenses
for each row execute function public.guard_financial_update();

drop trigger if exists expenses_audit on public.expenses;
create trigger expenses_audit after insert or update or delete on public.expenses
for each row execute function public.audit_row_change();
