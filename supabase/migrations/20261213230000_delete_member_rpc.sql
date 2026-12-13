-- =============================================================================
-- Permanent member deletion for approved administrators.
--
-- Previously there was NO delete privilege/policy on public.members and
-- contributions.member_id was NOT NULL with ON DELETE RESTRICT, so every
-- delete was denied (even for the owner). Fixed here:
--   * member_id becomes nullable and the FK becomes ON DELETE SET NULL, so
--     deleting a member preserves all their contribution records (including
--     historical/closed-year rows, which the active-year trigger would
--     otherwise block from being updated by hand).
--   * public.delete_member(uuid) — SECURITY DEFINER RPC, consistent with the
--     other financial write RPCs: any approved admin (owner or admin) may
--     delete; the original owner's member record is the only protected one.
-- =============================================================================

alter table public.contributions
  alter column member_id drop not null;

alter table public.contributions
  drop constraint if exists contributions_member_id_fkey;

alter table public.contributions
  add constraint contributions_member_id_fkey
  foreign key (member_id) references public.members (id) on delete set null;

create or replace function public.delete_member(p_member_id uuid)
returns public.members
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_member public.members%rowtype;
begin
  if not public.is_approved_admin() then
    raise exception 'not_allowed';
  end if;

  select * into v_member
  from public.members
  where id = p_member_id
  for update;

  if not found then
    raise exception 'member_not_found';
  end if;

  -- Only the original owner is protected from deletion.
  if exists (
    select 1
    from public.profiles p
    where p.id = p_member_id
      and p.role = 'owner'
  ) then
    raise exception 'cannot_delete_owner';
  end if;

  -- ON DELETE SET NULL preserves the member's contribution records.
  delete from public.members where id = p_member_id;

  return v_member;
end;
$$;

revoke all on function public.delete_member(uuid) from public, anon;
grant execute on function public.delete_member(uuid) to authenticated;
