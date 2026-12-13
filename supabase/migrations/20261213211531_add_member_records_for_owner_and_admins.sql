-- Add member records for owner and approved administrators.
-- This migration ensures that the owner (created via bootstrap) and all
-- approved administrators have a corresponding fund member record so they
-- can record and track their monthly contributions alongside other members.

-- -----------------------------------------------------
-- 1) Ensure the owner has a member record.
--    The bootstrap-owner function already creates this, but we add it
--    here as a safeguard for existing deployments that bootstrap again.
-- -----------------------------------------------------
do $$
declare
  v_owner_id uuid;
  v_member_uuid uuid;
begin
  -- Get the owner's profile id
  select id into v_owner_id
  from public.profiles
  where role = 'owner' and status = 'approved'
  limit 1;

  if v_owner_id is null then
    raise notice 'no owner found; skipping owner member creation';
    return;
  end if;

  -- Try to find an existing member record for this owner
  select id into v_member_uuid
  from public.members
  where id = v_owner_id;

  if not found then
    -- Insert member record for the owner using the profile's data
    insert into public.members (id, full_name, phone, is_active, joined_at)
    values (v_owner_id,
            (select full_name from public.profiles where id = v_owner_id),
            (select phone from public.profiles where id = v_owner_id),
            true, current_date);
    raise notice 'owner member record created for id %', v_owner_id;
  else
    raise notice 'owner member record already exists for id %', v_owner_id;
  end if;
end $$;

-- -----------------------------------------------------
-- 2) Ensure approved administrators have member records.
--    The manage_admin function already handles this on approve/restore,
--    but we add it here as a one-time catch-up for existing approved admins.
-- -----------------------------------------------------
do $$
declare
  v_admin_id uuid;
  v_member_uuid uuid;
  v_full_name text;
  v_phone text;
begin
  for v_admin_id in
    select id from public.profiles where status = 'approved' and role = 'admin'
  loop
    -- Check if member record already exists
    select id into v_member_uuid
    from public.members
    where id = v_admin_id;

    if not found then
      -- Get the admin's profile data
      select full_name, phone into v_full_name, v_phone
      from public.profiles
      where id = v_admin_id;

      insert into public.members (id, full_name, phone, is_active, joined_at)
      values (v_admin_id, v_full_name, v_phone, true, current_date);
      raise notice 'member record created for admin id %', v_admin_id;
    else
      raise notice 'member record already exists for admin id %', v_admin_id;
    end if;
  end loop;
end $$;
