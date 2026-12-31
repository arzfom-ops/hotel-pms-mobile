-- Release v1.12 — Multi-property memberships, the property switcher, assisted
-- onboarding for the platform owner and Owner-managed staff accounts.
-- Apply after 0016 when upgrading an existing database.
--
--   1. public.property_memberships — one row per (user, property) with its role
--   2. public.user_active_property — the branch a user is currently looking at
--   3. Zero-breakage backfill from public.staff
--   4. current_property_id() resolves the active branch, with safe fallbacks
--   5. list_my_properties() / switch_active_property() for the header switcher
--   6. bootstrap_property() joins an existing membership instead of creating a
--      second hotel, and admin_provision_property() lets the platform owner open
--      a brand-new partner or a 2nd/3rd branch for an existing Owner
--   7. owner_upsert_membership() — Owner-side add / change role / activate staff
--
-- Every statement is idempotent so the migration can be re-run safely.

-- --------------------------------------------------------- memberships

create table if not exists public.property_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  role_id uuid not null references public.roles (id),
  full_name text not null,
  email text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, property_id)
);

create index if not exists property_memberships_user_idx
  on public.property_memberships (user_id);
create index if not exists property_memberships_property_idx
  on public.property_memberships (property_id, is_active);

alter table public.property_memberships enable row level security;

-- A user always sees their own rows (so the switcher can list every branch) and
-- every row of the branch they are working in (so Owners can manage the team).
drop policy if exists property_memberships_select_self on public.property_memberships;
create policy property_memberships_select_self on public.property_memberships
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists property_memberships_select_property on public.property_memberships;
create policy property_memberships_select_property on public.property_memberships
  for select to authenticated
  using (property_id = public.current_property_id());

grant select on public.property_memberships to authenticated;

-- ---------------------------------------------------- active property

create table if not exists public.user_active_property (
  user_id uuid primary key references auth.users (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  updated_at timestamptz not null default now()
);

alter table public.user_active_property enable row level security;

drop policy if exists user_active_property_select_self on public.user_active_property;
create policy user_active_property_select_self on public.user_active_property
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists user_active_property_update_self on public.user_active_property;
create policy user_active_property_update_self on public.user_active_property
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, update on public.user_active_property to authenticated;

-- ------------------------------------------------------ zero-breakage backfill

-- Every existing single-property staff row becomes a membership on that branch,
-- so nothing that works today changes behaviour after the upgrade.
insert into public.property_memberships (user_id, property_id, role_id, full_name, email, is_active)
select s.id, s.property_id, s.role_id, s.full_name, s.email, s.is_active
  from public.staff s
on conflict (user_id, property_id) do nothing;

insert into public.user_active_property (user_id, property_id)
select s.id, s.property_id
  from public.staff s
on conflict (user_id) do nothing;

-- ------------------------------------------------- current property resolution

-- The active branch is the one picked in the switcher, but only while the user
-- still has an active membership there. Otherwise fall back to the first active
-- membership and finally to the legacy staff row.
create or replace function public.current_property_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select uap.property_id
        from public.user_active_property uap
        join public.property_memberships pm
          on pm.user_id = uap.user_id
         and pm.property_id = uap.property_id
         and pm.is_active
       where uap.user_id = auth.uid()
    ),
    (
      select pm.property_id
        from public.property_memberships pm
       where pm.user_id = auth.uid()
         and pm.is_active
       order by pm.created_at, pm.property_id
       limit 1
    ),
    (
      select s.property_id
        from public.staff s
       where s.id = auth.uid()
         and s.is_active
       limit 1
    )
  );
$$;

-- ------------------------------------------------------------ switcher RPCs

create or replace function public.list_my_properties()
returns table (
  property_id uuid,
  name text,
  city text,
  role_name text,
  subscription_status text,
  is_current boolean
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
         r.name,
         p.subscription_status,
         coalesce(p.id = v_current, false)
    from public.property_memberships pm
    join public.properties p on p.id = pm.property_id
    join public.roles r on r.id = pm.role_id
   where pm.user_id = v_uid
     and pm.is_active
   order by p.name;
end;
$$;

revoke all on function public.list_my_properties() from public;
grant execute on function public.list_my_properties() to authenticated;

-- Switching branch also rewrites the legacy single-property staff row so every
-- pre-v1.12 query (and RLS policy) keeps reading the branch the user picked.
create or replace function public.switch_active_property(p_property_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_membership public.property_memberships;
  v_property public.properties;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if p_property_id is null then
    raise exception 'PROPERTY_REQUIRED';
  end if;

  select * into v_membership
    from public.property_memberships
   where user_id = v_uid
     and property_id = p_property_id
     and is_active
   limit 1;

  if v_membership.id is null then
    raise exception 'FORBIDDEN: no active membership for this property';
  end if;

  insert into public.user_active_property (user_id, property_id, updated_at)
  values (v_uid, p_property_id, now())
  on conflict (user_id) do update
    set property_id = excluded.property_id,
        updated_at = now();

  insert into public.staff (id, property_id, role_id, full_name, email, is_active)
  values (v_uid, p_property_id, v_membership.role_id, v_membership.full_name, v_membership.email, true)
  on conflict (id) do update
    set property_id = excluded.property_id,
        role_id = excluded.role_id,
        is_active = true,
        updated_at = now();

  select * into v_property from public.properties where id = p_property_id;

  return jsonb_build_object(
    'property_id', p_property_id,
    'name', v_property.name,
    'role_id', v_membership.role_id
  );
end;
$$;

revoke all on function public.switch_active_property(uuid) from public;
grant execute on function public.switch_active_property(uuid) to authenticated;

-- ------------------------------------------------------ onboarding defaults

-- Same body as 0016 plus memberships: a brand-new signup creates the property,
-- the Owner role, the membership and the active branch in one transaction. An
-- invited staff member (membership already exists, no staff row yet) joins that
-- branch instead of accidentally opening a second hotel.
create or replace function public.bootstrap_property(
  p_name text,
  p_full_name text default null,
  p_email text default null,
  p_city text default null,
  p_plan text default 'STARTER',
  p_extra_rooms integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_property_id uuid;
  v_owner_role_id uuid;
  v_full_name text;
  v_email text;
  v_plan text := upper(btrim(coalesce(p_plan, 'STARTER')));
  v_extra_rooms integer := greatest(coalesce(p_extra_rooms, 0), 0);
  v_owner_permissions jsonb := '[
    "today","rooms","finance","reports","settings",
    "fo.actions","hk.actions","finance.verify","settings.manage","reports.export","night_audit"
  ]'::jsonb;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select property_id into v_property_id from public.staff where id = v_uid limit 1;
  if v_property_id is not null then
    return jsonb_build_object('property_id', v_property_id, 'created', false);
  end if;

  select coalesce(nullif(trim(coalesce(p_full_name, '')), ''), split_part(coalesce(u.email, 'owner@hotel.local'), '@', 1)),
         coalesce(nullif(trim(coalesce(p_email, '')), ''), u.email, '')
    into v_full_name, v_email
    from auth.users u
   where u.id = v_uid;

  v_full_name := coalesce(nullif(trim(v_full_name), ''), 'Owner');
  v_email := coalesce(v_email, '');

  -- Invited staff: an active membership already decides the branch.
  select pm.property_id, pm.role_id
    into v_property_id, v_owner_role_id
    from public.property_memberships pm
   where pm.user_id = v_uid
     and pm.is_active
   order by pm.created_at, pm.property_id
   limit 1;

  if v_property_id is not null then
    insert into public.staff (id, property_id, role_id, full_name, email, is_active)
    values (v_uid, v_property_id, v_owner_role_id, v_full_name, v_email, true)
    on conflict (id) do nothing;

    insert into public.user_active_property (user_id, property_id)
    values (v_uid, v_property_id)
    on conflict (user_id) do nothing;

    return jsonb_build_object(
      'property_id', v_property_id,
      'created', false,
      'joined_existing', true
    );
  end if;

  if coalesce(trim(p_name), '') = '' then
    raise exception 'PROPERTY_NAME_REQUIRED';
  end if;

  if v_plan not in ('STARTER', 'BASIC', 'GROWTH', 'STANDARD', 'PRO') then
    raise exception 'INVALID_PLAN';
  end if;

  insert into public.properties (
    name, city, subscription_plan, extra_rooms,
    subscription_status, trial_ends_at, subscription_ends_at
  )
  values (
    trim(p_name),
    nullif(btrim(coalesce(p_city, '')), ''),
    v_plan,
    v_extra_rooms,
    'TRIAL',
    now() + interval '14 days',
    null
  )
  returning id into v_property_id;

  update public.properties
     set current_business_date = (now() at time zone timezone)::date
   where id = v_property_id;

  insert into public.meal_plans
    (property_id, code, name, includes_breakfast, breakfast_rate_per_pax, is_default, is_active)
  values
    (v_property_id, 'RO', 'Room Only', false, 0, true, true),
    (v_property_id, 'RB', 'Room Breakfast', true, 35000, false, true);

  insert into public.rate_plans
    (property_id, code, name, modifier_type, modifier_value, room_type_id, default_segment, is_active)
  values
    (v_property_id, 'BAR', 'BAR — Publish / Normal', 'PERCENT', 0, null, null, true),
    (v_property_id, 'CORP', 'Corporate — Diskon 10%', 'PERCENT', -10, null, 'CORPORATE', true),
    (v_property_id, 'PROMO', 'Promo / Diskon 15%', 'PERCENT', -15, null, null, true);

  insert into public.roles (property_id, name, description, is_system_owner, permissions)
  values (v_property_id, 'Owner',
          'Full access to every module. System role, cannot be deleted.',
          true, v_owner_permissions)
  returning id into v_owner_role_id;

  insert into public.roles (property_id, name, description, permissions) values
    (v_property_id, 'Front Office',
     'Arrivals, departures, walk-in bookings and folio cashiering.',
     '["today","rooms","finance","reports","fo.actions","reports.export","night_audit"]'::jsonb),
    (v_property_id, 'Housekeeping',
     'Room cleaning, OOO reporting and housekeeping history.',
     '["today","rooms","hk.actions"]'::jsonb),
    (v_property_id, 'Finance',
     'Shift handover verification, OTA receivables and financial reports.',
     '["finance","reports","finance.verify","reports.export","night_audit"]'::jsonb);

  insert into public.staff (id, property_id, role_id, full_name, email)
  values (v_uid, v_property_id, v_owner_role_id, v_full_name, v_email);

  insert into public.property_memberships (user_id, property_id, role_id, full_name, email, is_active)
  values (v_uid, v_property_id, v_owner_role_id, v_full_name, v_email, true)
  on conflict (user_id, property_id) do update
    set role_id = excluded.role_id,
        full_name = excluded.full_name,
        email = excluded.email,
        is_active = true;

  insert into public.user_active_property (user_id, property_id)
  values (v_uid, v_property_id)
  on conflict (user_id) do nothing;

  return jsonb_build_object(
    'property_id', v_property_id,
    'created', true,
    'subscription_plan', v_plan,
    'extra_rooms', v_extra_rooms,
    'subscription_status', 'TRIAL',
    'trial_ends_at', now() + interval '14 days'
  );
end;
$$;

revoke all on function public.bootstrap_property(text, text, text, text, text, integer) from public;
grant execute on function public.bootstrap_property(text, text, text, text, text, integer) to authenticated;

-- ------------------------------------------- platform owner assisted onboarding

-- Opens a hotel on behalf of a partner. Works for a brand-new Owner account and
-- for a 2nd/3rd branch of an Owner that is already registered: the existing
-- membership, staff row and active branch are all reused.
create or replace function public.admin_provision_property(
  p_owner_user_id uuid,
  p_owner_full_name text,
  p_owner_email text,
  p_name text,
  p_city text,
  p_plan text,
  p_extra_rooms integer,
  p_status text,
  p_ends_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan text := upper(btrim(coalesce(p_plan, 'STARTER')));
  v_status text := upper(btrim(coalesce(p_status, 'TRIAL')));
  v_extra_rooms integer := greatest(coalesce(p_extra_rooms, 0), 0);
  v_property_id uuid;
  v_owner_role_id uuid;
  v_full_name text := coalesce(nullif(btrim(coalesce(p_owner_full_name, '')), ''), 'Owner');
  v_email text := coalesce(btrim(coalesce(p_owner_email, '')), '');
  v_trial_ends_at timestamptz;
  v_subscription_ends_at timestamptz;
  v_owner_permissions jsonb := '[
    "today","rooms","finance","reports","settings",
    "fo.actions","hk.actions","finance.verify","settings.manage","reports.export","night_audit"
  ]'::jsonb;
begin
  -- auth.uid() is null for the service role used by the /admin server action.
  if auth.uid() is not null and not public.is_platform_admin() then
    raise exception 'FORBIDDEN';
  end if;

  if p_owner_user_id is null then
    raise exception 'OWNER_REQUIRED';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_owner_user_id) then
    raise exception 'OWNER_NOT_FOUND';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'PROPERTY_NAME_REQUIRED';
  end if;
  if v_plan not in ('STARTER', 'BASIC', 'GROWTH', 'STANDARD', 'PRO') then
    raise exception 'INVALID_PLAN';
  end if;
  if v_status not in ('TRIAL', 'ACTIVE') then
    raise exception 'INVALID_STATUS';
  end if;

  if v_status = 'TRIAL' then
    v_trial_ends_at := coalesce(p_ends_at, now() + interval '14 days');
    v_subscription_ends_at := null;
  else
    v_trial_ends_at := null;
    v_subscription_ends_at := coalesce(p_ends_at, now() + interval '30 days');
  end if;

  insert into public.properties (
    name, city, subscription_plan, extra_rooms,
    subscription_status, trial_ends_at, subscription_ends_at
  )
  values (
    trim(p_name),
    nullif(btrim(coalesce(p_city, '')), ''),
    v_plan,
    v_extra_rooms,
    v_status,
    v_trial_ends_at,
    v_subscription_ends_at
  )
  returning id into v_property_id;

  update public.properties
     set current_business_date = (now() at time zone timezone)::date
   where id = v_property_id;

  insert into public.meal_plans
    (property_id, code, name, includes_breakfast, breakfast_rate_per_pax, is_default, is_active)
  values
    (v_property_id, 'RO', 'Room Only', false, 0, true, true),
    (v_property_id, 'RB', 'Room Breakfast', true, 35000, false, true);

  insert into public.rate_plans
    (property_id, code, name, modifier_type, modifier_value, room_type_id, default_segment, is_active)
  values
    (v_property_id, 'BAR', 'BAR — Publish / Normal', 'PERCENT', 0, null, null, true),
    (v_property_id, 'CORP', 'Corporate — Diskon 10%', 'PERCENT', -10, null, 'CORPORATE', true),
    (v_property_id, 'PROMO', 'Promo / Diskon 15%', 'PERCENT', -15, null, null, true);

  insert into public.roles (property_id, name, description, is_system_owner, permissions)
  values (v_property_id, 'Owner',
          'Full access to every module. System role, cannot be deleted.',
          true, v_owner_permissions)
  returning id into v_owner_role_id;

  insert into public.roles (property_id, name, description, permissions) values
    (v_property_id, 'Front Office',
     'Arrivals, departures, walk-in bookings and folio cashiering.',
     '["today","rooms","finance","reports","fo.actions","reports.export","night_audit"]'::jsonb),
    (v_property_id, 'Housekeeping',
     'Room cleaning, OOO reporting and housekeeping history.',
     '["today","rooms","hk.actions"]'::jsonb),
    (v_property_id, 'Finance',
     'Shift handover verification, OTA receivables and financial reports.',
     '["finance","reports","finance.verify","reports.export","night_audit"]'::jsonb);

  insert into public.property_memberships (user_id, property_id, role_id, full_name, email, is_active)
  values (p_owner_user_id, v_property_id, v_owner_role_id, v_full_name, v_email, true)
  on conflict (user_id, property_id) do update
    set role_id = excluded.role_id,
        full_name = excluded.full_name,
        email = excluded.email,
        is_active = true;

  -- A user that already works somewhere else keeps their staff row: switching
  -- branch is an explicit action, never a side effect of provisioning.
  insert into public.staff (id, property_id, role_id, full_name, email, is_active)
  values (p_owner_user_id, v_property_id, v_owner_role_id, v_full_name, v_email, true)
  on conflict (id) do nothing;

  insert into public.user_active_property (user_id, property_id)
  values (p_owner_user_id, v_property_id)
  on conflict (user_id) do nothing;

  return jsonb_build_object(
    'property_id', v_property_id,
    'owner_role_id', v_owner_role_id,
    'owner_user_id', p_owner_user_id,
    'name', trim(p_name),
    'subscription_plan', v_plan,
    'extra_rooms', v_extra_rooms,
    'subscription_status', v_status,
    'trial_ends_at', v_trial_ends_at,
    'subscription_ends_at', v_subscription_ends_at
  );
end;
$$;

revoke all on function public.admin_provision_property(uuid, text, text, text, text, text, integer, text, timestamptz) from public;
grant execute on function public.admin_provision_property(uuid, text, text, text, text, text, integer, text, timestamptz) to authenticated;

-- ------------------------------------------------- owner staff management RPC

-- Adds or edits one membership of the caller's active branch and keeps the
-- legacy staff row + active branch consistent. Guards:
--   * caller must hold settings.manage on current_property_id()
--   * the role must belong to that property
--   * an Owner can never deactivate or demote their own membership
create or replace function public.owner_upsert_membership(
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
  v_property_id uuid := public.current_property_id();
  v_role public.roles;
  v_existing public.property_memberships;
  v_full_name text := coalesce(nullif(btrim(coalesce(p_full_name, '')), ''), 'Staff');
  v_email text := coalesce(btrim(coalesce(p_email, '')), '');
  v_next_property uuid;
  v_next_role uuid;
  v_membership_id uuid;
begin
  if v_property_id is null then
    raise exception 'NO_ACTIVE_PROPERTY';
  end if;
  if not public.has_permission('settings.manage') then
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
     and property_id = v_property_id;
  if v_role.id is null then
    raise exception 'ROLE_NOT_FOUND';
  end if;

  select * into v_existing
    from public.property_memberships
   where user_id = p_user_id
     and property_id = v_property_id;

  if p_user_id = auth.uid() then
    if not coalesce(p_is_active, true) then
      raise exception 'CANNOT_DEACTIVATE_SELF';
    end if;
    if v_existing.id is not null and v_existing.role_id <> v_role.id then
      raise exception 'CANNOT_DEMOTE_SELF';
    end if;
  end if;

  insert into public.property_memberships (user_id, property_id, role_id, full_name, email, is_active)
  values (p_user_id, v_property_id, v_role.id, v_full_name, v_email, coalesce(p_is_active, true))
  on conflict (user_id, property_id) do update
    set role_id = excluded.role_id,
        full_name = excluded.full_name,
        email = excluded.email,
        is_active = excluded.is_active
  returning id into v_membership_id;

  if coalesce(p_is_active, true) then
    insert into public.staff (id, property_id, role_id, full_name, email, is_active)
    values (p_user_id, v_property_id, v_role.id, v_full_name, v_email, true)
    on conflict (id) do update
      set property_id = excluded.property_id,
          role_id = excluded.role_id,
          is_active = true,
          updated_at = now()
      where public.staff.property_id = v_property_id;

    insert into public.user_active_property (user_id, property_id)
    values (p_user_id, v_property_id)
    on conflict (user_id) do nothing;
  else
    -- Move the legacy staff row to another branch, or lock it out entirely.
    select pm.property_id, pm.role_id
      into v_next_property, v_next_role
      from public.property_memberships pm
     where pm.user_id = p_user_id
       and pm.is_active
       and pm.property_id <> v_property_id
     order by pm.created_at, pm.property_id
     limit 1;

    if v_next_property is not null then
      update public.staff
         set property_id = v_next_property,
             role_id = v_next_role,
             updated_at = now()
       where id = p_user_id
         and property_id = v_property_id;

      update public.user_active_property
         set property_id = v_next_property,
             updated_at = now()
       where user_id = p_user_id
         and property_id = v_property_id;
    else
      update public.staff
         set is_active = false,
             updated_at = now()
       where id = p_user_id
         and property_id = v_property_id;
    end if;
  end if;

  return jsonb_build_object(
    'membership_id', v_membership_id,
    'user_id', p_user_id,
    'property_id', v_property_id,
    'role_id', v_role.id,
    'role_name', v_role.name,
    'is_active', coalesce(p_is_active, true)
  );
end;
$$;

revoke all on function public.owner_upsert_membership(uuid, uuid, text, text, boolean) from public;
grant execute on function public.owner_upsert_membership(uuid, uuid, text, text, boolean) to authenticated;

notify pgrst, 'reload schema';
