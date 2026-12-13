-- =============================================================================
-- صندوق التكافل — 04: دوال الخدمة الخاصة بـ Edge Functions
-- These RPCs live in the public schema for PostgREST access but are granted
-- ONLY to service_role and verify the JWT role server-side.
-- =============================================================================

create or replace function private.assert_service_role()
returns void
language plpgsql
stable
security definer
set search_path = private, public, pg_temp
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
end;
$$;

revoke all on function private.assert_service_role() from public, anon, authenticated;

-- Returns the full credential record for a normalized phone, or null.
create or replace function public.service_get_credentials(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_result jsonb;
begin
  perform private.assert_service_role();

  select jsonb_build_object(
    'user_id', p.id,
    'full_name', p.full_name,
    'phone', p.phone,
    'role', p.role,
    'status', p.status,
    'pin_hash', c.pin_hash,
    'pin_salt', c.pin_salt,
    'failed_attempts', c.failed_attempts,
    'locked_until', c.locked_until,
    'reset_code_hash', c.reset_code_hash,
    'reset_code_expires_at', c.reset_code_expires_at
  )
  into v_result
  from public.profiles p
  join private.admin_credentials c on c.user_id = p.id
  where p.phone = p_phone;

  return v_result;
end;
$$;

create or replace function public.service_create_credentials(
  p_user_id uuid,
  p_pin_hash text,
  p_pin_salt text
)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  perform private.assert_service_role();

  insert into private.admin_credentials (user_id, pin_hash, pin_salt)
  values (p_user_id, p_pin_hash, p_pin_salt)
  on conflict (user_id) do update
    set pin_hash = excluded.pin_hash,
        pin_salt = excluded.pin_salt,
        pin_updated_at = now();
end;
$$;

create or replace function public.service_set_pin(
  p_user_id uuid,
  p_pin_hash text,
  p_pin_salt text
)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  perform private.assert_service_role();

  update private.admin_credentials
  set pin_hash = p_pin_hash,
      pin_salt = p_pin_salt,
      pin_updated_at = now(),
      failed_attempts = 0,
      locked_until = null,
      reset_code_hash = null,
      reset_code_expires_at = null
  where user_id = p_user_id;

  if not found then
    raise exception 'credentials_not_found';
  end if;
end;
$$;

create or replace function public.service_register_failure(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  perform private.assert_service_role();
  return private.register_pin_failure(p_user_id, 5, 15);
end;
$$;

create or replace function public.service_clear_failures(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  perform private.assert_service_role();
  perform private.clear_pin_failures(p_user_id);
end;
$$;

create or replace function public.service_set_reset_code(
  p_user_id uuid,
  p_code_hash text,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  perform private.assert_service_role();
  perform private.set_reset_code(p_user_id, p_code_hash, p_expires_at);
end;
$$;

create or replace function public.service_clear_reset_code(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  perform private.assert_service_role();

  update private.admin_credentials
  set reset_code_hash = null,
      reset_code_expires_at = null
  where user_id = p_user_id;
end;
$$;

create or replace function public.service_consume_attempt(
  p_key text,
  p_max_attempts integer,
  p_window_seconds integer,
  p_lock_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  perform private.assert_service_role();
  return private.consume_attempt(p_key, p_max_attempts, p_window_seconds, p_lock_seconds);
end;
$$;

create or replace function public.service_attempt_status(p_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_locked timestamptz;
begin
  perform private.assert_service_role();

  select locked_until into v_locked
  from private.auth_rate_limits
  where key = p_key;

  if v_locked is not null and v_locked > now() then
    return jsonb_build_object(
      'locked', true,
      'retry_after', ceil(extract(epoch from (v_locked - now())))::integer
    );
  end if;

  return jsonb_build_object('locked', false, 'retry_after', 0);
end;
$$;

create or replace function public.service_clear_attempts(p_keys text[])
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  perform private.assert_service_role();
  perform private.clear_attempts(p_keys);
end;
$$;

create or replace function public.service_has_owner()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.profiles where role = 'owner');
$$;

-- Grants: service_role only, never API roles.
revoke all on function public.service_get_credentials(text) from public, anon, authenticated;
revoke all on function public.service_create_credentials(uuid, text, text) from public, anon, authenticated;
revoke all on function public.service_set_pin(uuid, text, text) from public, anon, authenticated;
revoke all on function public.service_register_failure(uuid) from public, anon, authenticated;
revoke all on function public.service_clear_failures(uuid) from public, anon, authenticated;
revoke all on function public.service_set_reset_code(uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.service_clear_reset_code(uuid) from public, anon, authenticated;
revoke all on function public.service_consume_attempt(text, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.service_attempt_status(text) from public, anon, authenticated;
revoke all on function public.service_clear_attempts(text[]) from public, anon, authenticated;
revoke all on function public.service_has_owner() from public, anon, authenticated;

grant execute on function public.service_get_credentials(text) to service_role;
grant execute on function public.service_create_credentials(uuid, text, text) to service_role;
grant execute on function public.service_set_pin(uuid, text, text) to service_role;
grant execute on function public.service_register_failure(uuid) to service_role;
grant execute on function public.service_clear_failures(uuid) to service_role;
grant execute on function public.service_set_reset_code(uuid, text, timestamptz) to service_role;
grant execute on function public.service_clear_reset_code(uuid) to service_role;
grant execute on function public.service_consume_attempt(text, integer, integer, integer) to service_role;
grant execute on function public.service_attempt_status(text) to service_role;
grant execute on function public.service_clear_attempts(text[]) to service_role;
grant execute on function public.service_has_owner() to service_role;
