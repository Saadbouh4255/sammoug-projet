-- =============================================================================
-- Advance (next-year) contributions + member duplicate prevention + labels
-- audit follow-up. Backward-compatible: existing 5/6-arg RPC signatures are
-- kept; new overloads accept an explicit allocated financial year.
-- Annual closing deletes only the closed year's rows, so advance payments
-- for the following year survive and join that year's totals; the carried
-- opening balance excludes them to avoid double-counting.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Member duplicate prevention (normalized name / phone unique indexes)
-- Audited clean on production before adding (0 duplicates).
-- ---------------------------------------------------------------------------
create or replace function public.normalize_member_name(p_text text)
returns text
language sql
immutable
strict
set search_path = public, pg_temp
as $$
  select lower(regexp_replace(
    btrim(regexp_replace(
      translate(p_text, 'إأآةىؤئ', 'اااهيوي'),
      E'[\u064B-\u065F\u0670\u0640]', '', 'g')),
    '\s+', ' ', 'g'))
$$;

create or replace function public.normalize_member_phone(p_text text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select regexp_replace(coalesce(p_text, ''), '\D', '', 'g')
$$;

revoke all on function public.normalize_member_name(text) from public, anon;
revoke all on function public.normalize_member_phone(text) from public, anon;
grant execute on function public.normalize_member_name(text) to authenticated;
grant execute on function public.normalize_member_phone(text) to authenticated;

create unique index if not exists members_name_norm_uidx
  on public.members ((public.normalize_member_name(full_name)));

create unique index if not exists members_phone_norm_uidx
  on public.members ((public.normalize_member_phone(phone)))
  where public.normalize_member_phone(phone) <> '';

-- ---------------------------------------------------------------------------
-- Financial-year guard: contributions may be allocated to the active or the
-- following year; expenses remain active-year only.
-- ---------------------------------------------------------------------------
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

  if tg_table_name = 'contributions' then
    if new.financial_year not in (v_settings.active_financial_year, v_settings.active_financial_year + 1) then
      raise exception 'invalid_financial_year';
    end if;
  elsif new.financial_year is distinct from v_settings.active_financial_year then
    raise exception 'invalid_financial_year';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Contribution create/update overloads with explicit allocated year
-- ---------------------------------------------------------------------------
create or replace function public.create_contribution(
  p_member_id uuid,
  p_amount_minor bigint,
  p_month smallint,
  p_payment_date date,
  p_notes text,
  p_client_request_id uuid,
  p_financial_year smallint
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
  v_fin_year smallint;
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

  v_fin_year := coalesce(p_financial_year, v_settings.active_financial_year);
  if v_fin_year not in (v_settings.active_financial_year, v_settings.active_financial_year + 1) then
    raise exception 'invalid_financial_year';
  end if;

  v_month_end := (date_trunc('month', make_date(v_fin_year, p_month, 1)) + interval '1 month - 1 day')::date;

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
    p_member_id, p_amount_minor, p_month, v_fin_year,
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
  p_notes text,
  p_financial_year smallint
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
  if v_row.financial_year not in (v_settings.active_financial_year, v_settings.active_financial_year + 1) then
    raise exception 'invalid_financial_year';
  end if;
  if p_financial_year is not null and p_financial_year is distinct from v_row.financial_year then
    raise exception 'invalid_financial_year';
  end if;

  v_month_end := (date_trunc('month', make_date(v_row.financial_year, p_month, 1)) + interval '1 month - 1 day')::date;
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

revoke all on function public.create_contribution(uuid, bigint, smallint, date, text, uuid, smallint) from public, anon;
grant execute on function public.create_contribution(uuid, bigint, smallint, date, text, uuid, smallint) to authenticated;
revoke all on function public.update_contribution(uuid, bigint, smallint, date, text, smallint) from public, anon;
grant execute on function public.update_contribution(uuid, bigint, smallint, date, text, smallint) to authenticated;

-- ---------------------------------------------------------------------------
-- Aggregates may view the active or following year; available balance is
-- actual cash (opening + active + advance contributions - active expenses).
-- ---------------------------------------------------------------------------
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
  v_advance bigint;
  v_cash_contrib bigint;
  v_exp_active bigint;
begin
  if not public.is_approved_admin() then
    raise exception 'not_allowed';
  end if;

  select * into v_settings from public.fund_settings where id = 1;

  if p_year is distinct from v_settings.active_financial_year
     and p_year is distinct from v_settings.active_financial_year + 1 then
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

  select coalesce(sum(amount_minor), 0) into v_exp_active
  from public.expenses where financial_year = v_settings.active_financial_year;

  select coalesce(sum(amount_minor), 0) into v_advance
  from public.contributions
  where financial_year = v_settings.active_financial_year + 1;

  select coalesce(sum(amount_minor), 0) into v_cash_contrib
  from public.contributions
  where financial_year in (v_settings.active_financial_year, v_settings.active_financial_year + 1);

  -- Actual cash held: opening + all contributions received for the active
  -- and next year - active-year expenses. total_contributions_minor below
  -- stays the viewed year's allocated total.
  v_available := v_settings.opening_balance_minor + v_cash_contrib - v_exp_active;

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
    'advance_contributions_minor', v_advance,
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

  if p_year is distinct from v_settings.active_financial_year
     and p_year is distinct from v_settings.active_financial_year + 1 then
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

-- ---------------------------------------------------------------------------
-- Annual closing: delete only the closed year's records (existing logic);
-- advance contributions for the new year survive. Carried balance excludes
-- advance amounts (they will count as new-year contributions) while the
-- reported cash balance includes them.
-- ---------------------------------------------------------------------------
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
  v_advance bigint;
  v_cash bigint;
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

  select coalesce(sum(amount_minor), 0) into v_advance
  from public.contributions where financial_year = v_new_year;

  -- Cash actually held includes advance payments for the new year, but the
  -- carried opening balance excludes them: those rows survive the close and
  -- will count as new-year contributions, so counting them in the carried
  -- balance too would double-count.
  v_cash := v_balance + v_advance;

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
      'advance_contributions_minor', v_advance,
      'cash_balance_minor', v_cash,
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
    'advance_contributions_minor', v_advance,
    'cash_balance_minor', v_cash,
    'carried_balance_minor', v_carried,
    'opening_balance_minor', v_carried
  );
end;
$$;
