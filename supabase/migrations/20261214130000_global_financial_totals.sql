-- =============================================================================
-- Global financial totals: dashboard totals now cover ALL contributions and
-- expenses currently stored, regardless of allocated year. Advance payments
-- for the following year are a subset of the global contribution total and
-- must never be added again. Available balance = opening + all stored
-- contributions - all stored expenses. Annual closing still deletes only
-- the closed year's records; its carried opening balance excludes the
-- surviving (advance) rows so they are not counted twice.
-- Monthly aggregates remain scoped to the viewed year/month.
-- =============================================================================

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

  -- Global totals cover every contribution/expense currently stored,
  -- regardless of allocated year (advance payments included). The monthly
  -- block below stays scoped to the viewed year/month.
  select coalesce(sum(amount_minor), 0) into v_contrib
  from public.contributions;

  select coalesce(sum(amount_minor), 0) into v_exp
  from public.expenses;

  select coalesce(sum(amount_minor), 0) into v_advance
  from public.contributions
  where financial_year = v_settings.active_financial_year + 1;

  -- Actual cash held: opening + ALL stored contributions (advance payments
  -- are already inside v_contrib and must not be added again) - ALL stored
  -- expenses. advance_contributions_minor is an informational subset.
  v_cash_contrib := v_contrib;
  v_exp_active := v_exp;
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
  v_all_contrib bigint;
  v_all_exp bigint;
  v_remaining_contrib bigint;
  v_remaining_exp bigint;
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

  select coalesce(sum(amount_minor), 0) into v_all_contrib
  from public.contributions;
  select coalesce(sum(amount_minor), 0) into v_all_exp
  from public.expenses;
  select coalesce(sum(amount_minor), 0) into v_remaining_contrib
  from public.contributions where financial_year <> v_closed_year;
  select coalesce(sum(amount_minor), 0) into v_remaining_exp
  from public.expenses where financial_year <> v_closed_year;

  -- Cash actually held = opening + ALL stored contributions - ALL stored
  -- expenses. The carried opening balance excludes the surviving rows'
  -- amounts (they remain stored and will count in the new year's global
  -- total), so advance payments are never counted twice:
  -- carried = cash - remaining contributions + remaining expenses.
  v_cash := v_settings.opening_balance_minor + v_all_contrib - v_all_exp;
  v_balance := v_cash - v_remaining_contrib + v_remaining_exp;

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
