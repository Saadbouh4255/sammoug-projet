-- =============================================================================
-- Administrator <-> member linking by normalized phone.
-- A person who is already a fund member and later becomes an approved
-- administrator keeps ONE member record: approval links profiles.member_id
-- to that existing record instead of inserting a duplicate member.
-- Backfill only fills member_id where a member already exists (self-linked
-- by id first, then by normalized phone); it never creates/deletes/merges
-- member records. Audited on production first: 0 phone-matched duplicate
-- person records existed.
-- =============================================================================

alter table public.profiles
  add column if not exists member_id uuid references public.members (id) on delete set null;

create index if not exists profiles_member_id_idx
  on public.profiles (member_id) where member_id is not null;

-- Self-linked records (member.id = profile.id, the historical convention).
update public.profiles p
set member_id = m.id
from public.members m
where p.member_id is null and m.id = p.id;

-- Phone-linked records (existing member with the same normalized phone).
update public.profiles p
set member_id = m.id
from public.members m
where p.member_id is null
  and m.id <> p.id
  and public.normalize_member_phone(m.phone) = public.normalize_member_phone(p.phone)
  and public.normalize_member_phone(p.phone) <> '';

-- Approval (and restore) now links instead of duplicating.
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

  -- Ensure approved administrators have a fund member record so they can
  -- contribute, without ever creating a duplicate: link by normalized phone
  -- to the existing member record (preserving its id, name and history) when
  -- one exists; only create a new member when none matches.
  if p_action in ('approve', 'restore') then
    select id into v_member_uuid
    from public.members
    where public.normalize_member_phone(phone) = public.normalize_member_phone(v_target.phone)
      and public.normalize_member_phone(v_target.phone) <> ''
    order by (id = p_user_id) desc
    limit 1;
    if found then
      update public.profiles set member_id = v_member_uuid where id = p_user_id;
    else
      insert into public.members (id, full_name, phone, is_active, joined_at)
      values (p_user_id, v_target.full_name, v_target.phone, true, current_date);
      update public.profiles set member_id = p_user_id where id = p_user_id;
    end if;
  end if;
end;
$$;
