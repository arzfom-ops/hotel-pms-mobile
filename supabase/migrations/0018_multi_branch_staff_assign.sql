-- Release v1.12.1 — branch-scoped permission checks and Owner-side multi-branch
-- staff assignment. Apply after 0017.
--
--   1. public.has_property_permission(property, permission) — the same question
--      as has_permission() but for an explicit branch instead of the active one
--   2. public.list_manageable_properties() — branches where the caller holds
--      settings.manage, each with the roles of that branch (branch picker)
--   3. public.owner_upsert_branch_membership(...) — one membership per branch,
--      keeping public.staff and public.user_active_property consistent
--   4. rooms_update_settings — lets settings.manage edit a room from Settings,
--      matching the permission the Kamar screen already checks
--
-- Every statement is idempotent so the migration can be re-run safely.

-- ------------------------------------------------- branch-scoped permissions

create or replace function public.has_property_permission(p_property_id uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    bool_or(r.is_system_owner or (r.permissions ? p_permission)),
    false
  )
  from public.property_memberships pm
  join public.roles r on r.id = pm.role_id
  where pm.user_id = auth.uid()
    and pm.property_id = p_property_id
    and pm.is_active;
$$;

revoke all on function public.has_property_permission(uuid, text) from public;
grant execute on function public.has_property_permission(uuid, text) to authenticated;

-- ----------------------------------------------------- manageable branches

-- Drives the "Assign Cabang" section of the Staff modal: one row per branch the
-- caller can manage, with the roles of that branch so the client can match a
-- role by name and offer a per-branch override.
create or replace function public.list_manageable_properties()
returns table (
  property_id uuid,
  name text,
  city text,
  is_current boolean,
  roles jsonb
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_current uuid;
begin
  if v_uid is null then
    return;
  end if;

  v_current := public.current_property_id();

  return query
  select p.id,
         p.name,
         p.city,
         coalesce(p.id = v_current, false),
         coalesce(
           (
             select jsonb_agg(
                      jsonb_build_object(
                        'id', r.id,
                        'name', r.name,
                        'is_system_owner', r.is_system_owner
                      )
                      order by r.is_system_owner desc, r.name
                    )
               from public.roles r
              where r.property_id = p.id
           ),
           '[]'::jsonb
         )
    from public.property_memberships pm
    join public.properties p on p.id = pm.property_id
   where pm.user_id = v_uid
     and pm.is_active
     and public.has_property_permission(p.id, 'settings.manage')
   order by p.name;
end;
$$;

revoke all on function public.list_manageable_properties() from public;
grant execute on function public.list_manageable_properties() to authenticated;

-- ------------------------------------------- owner multi-branch staff assignment

-- Same contract as owner_upsert_membership() in 0017, but the branch is explicit
-- so one Owner can assign the same account to several branches in one flow.
-- Guards:
--   * caller must hold settings.manage on p_property_id
--   * the role must belong to p_property_id
--   * an Owner can never deactivate or demote their own membership
create or replace function public.owner_upsert_branch_membership(
  p_property_id uuid,
  p_user_id uuid,
  p_role_id uuid,
  p_full_name text,
  p_email text,
  p_is_active boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.roles;
  v_existing public.property_memberships;
  v_full_name text := coalesce(nullif(btrim(coalesce(p_full_name, '')), ''), 'Staff');
  v_email text := coalesce(btrim(coalesce(p_email, '')), '');
  v_next_property uuid;
  v_next_role uuid;
  v_membership_id uuid;
begin
  if p_property_id is null then
    raise exception 'PROPERTY_REQUIRED';
  end if;
  if not public.has_property_permission(p_property_id, 'settings.manage') then
    raise exception 'FORBIDDEN';
  end if;
  if p_user_id is null then
    raise exception 'USER_REQUIRED';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'USER_NOT_FOUND';
  end if;

  select * into v_role
    from public.roles
   where id = p_role_id
     and property_id = p_property_id;
  if v_role.id is null then
    raise exception 'ROLE_NOT_FOUND';
  end if;

  select * into v_existing
    from public.property_memberships
   where user_id = p_user_id
     and property_id = p_property_id;

  if p_user_id = auth.uid() then
    if not coalesce(p_is_active, true) then
      raise exception 'CANNOT_DEACTIVATE_SELF';
    end if;
    if v_existing.id is not null and v_existing.role_id <> v_role.id then
      raise exception 'CANNOT_DEMOTE_SELF';
    end if;
  end if;

  insert into public.property_memberships (user_id, property_id, role_id, full_name, email, is_active)
  values (p_user_id, p_property_id, v_role.id, v_full_name, v_email, coalesce(p_is_active, true))
  on conflict (user_id, property_id) do update
    set role_id = excluded.role_id,
        full_name = excluded.full_name,
        email = excluded.email,
        is_active = excluded.is_active
  returning id into v_membership_id;

  if coalesce(p_is_active, true) then
    insert into public.staff (id, property_id, role_id, full_name, email, is_active)
    values (p_user_id, p_property_id, v_role.id, v_full_name, v_email, true)
    on conflict (id) do update
      set property_id = excluded.property_id,
          role_id = excluded.role_id,
          is_active = true,
          updated_at = now()
      where public.staff.property_id = p_property_id;

    insert into public.user_active_property (user_id, property_id)
    values (p_user_id, p_property_id)
    on conflict (user_id) do nothing;
  else
    -- Move the legacy staff row to another branch, or lock it out entirely.
    select pm.property_id, pm.role_id
      into v_next_property, v_next_role
      from public.property_memberships pm
     where pm.user_id = p_user_id
       and pm.is_active
       and pm.property_id <> p_property_id
     order by pm.created_at, pm.property_id
     limit 1;

    if v_next_property is not null then
      update public.staff
         set property_id = v_next_property,
             role_id = v_next_role,
             updated_at = now()
       where id = p_user_id
         and property_id = p_property_id;

      update public.user_active_property
         set property_id = v_next_property,
             updated_at = now()
       where user_id = p_user_id
         and property_id = p_property_id;
    else
      update public.staff
         set is_active = false,
             updated_at = now()
       where id = p_user_id
         and property_id = p_property_id;
    end if;
  end if;

  return jsonb_build_object(
    'membership_id', v_membership_id,
    'user_id', p_user_id,
    'property_id', p_property_id,
    'role_id', v_role.id,
    'role_name', v_role.name,
    'is_active', coalesce(p_is_active, true)
  );
end;
$$;

revoke all on function public.owner_upsert_branch_membership(uuid, uuid, uuid, text, text, boolean) from public;
grant execute on function public.owner_upsert_branch_membership(uuid, uuid, uuid, text, text, boolean) to authenticated;

-- ------------------------------------------------ room edits from Settings

-- Settings → Kamar (edit nomor / lantai / kategori) is gated by settings.manage,
-- but the v1.0 policy only accepts the "rooms" permission. This additive policy
-- keeps both roles working; the Owner role already holds both.
drop policy if exists rooms_update_settings on public.rooms;
create policy rooms_update_settings on public.rooms
  for update to authenticated
  using (property_id = public.current_property_id() and public.has_permission('settings.manage'))
  with check (property_id = public.current_property_id() and public.has_permission('settings.manage'));

notify pgrst, 'reload schema';
