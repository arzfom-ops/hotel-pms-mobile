-- Release v1.11 — Partner self-registration, tiered subscription billing and the
-- platform owner console. Apply after 0015 when upgrading an existing database.
--
--   1. public.platform_admins + public.is_platform_admin()
--   2. SaaS subscription columns on public.properties (plan, add-on, status, dates)
--   3. Backfill so properties that are live today are never locked out
--   4. bootstrap_property() accepts city / plan / extra rooms and starts a 14-day trial
--   5. Subscription guard so only the platform owner can change billing columns
--   6. Platform owner RPCs: admin_list_properties() / admin_update_property_subscription()
--
-- Every statement is idempotent so the migration can be re-run safely.

-- --------------------------------------------------------- platform admins

create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  created_at timestamptz not null default now()
);

alter table public.platform_admins enable row level security;

drop policy if exists platform_admins_select_self on public.platform_admins;
create policy platform_admins_select_self on public.platform_admins
  for select to authenticated
  using (user_id = auth.uid());

-- Writes stay in the Supabase SQL editor / service role. To promote the first
-- owner, sign that user up and run:
--   insert into public.platform_admins (user_id, email, full_name)
--   select id, email, coalesce(raw_user_meta_data ->> 'full_name', 'Platform Owner')
--     from auth.users where email = 'owner@your-domain.id'
--   on conflict (user_id) do nothing;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.platform_admins pa where pa.user_id = auth.uid());
$$;

revoke all on function public.is_platform_admin() from public;
grant execute on function public.is_platform_admin() to authenticated;

-- ------------------------------------------------------ subscription columns

alter table public.properties add column if not exists city text;

alter table public.properties add column if not exists subscription_plan text not null default 'STARTER';
alter table public.properties drop constraint if exists properties_subscription_plan_check;
alter table public.properties
  add constraint properties_subscription_plan_check
  check (subscription_plan in ('STARTER', 'BASIC', 'GROWTH', 'STANDARD', 'PRO'));

alter table public.properties add column if not exists extra_rooms integer not null default 0;
alter table public.properties drop constraint if exists properties_extra_rooms_check;
alter table public.properties
  add constraint properties_extra_rooms_check
  check (extra_rooms >= 0);

alter table public.properties add column if not exists subscription_status text not null default 'TRIAL';
alter table public.properties drop constraint if exists properties_subscription_status_check;
alter table public.properties
  add constraint properties_subscription_status_check
  check (subscription_status in ('TRIAL', 'ACTIVE', 'SUSPENDED'));

alter table public.properties add column if not exists trial_ends_at timestamptz;
alter table public.properties add column if not exists subscription_ends_at timestamptz;

-- Properties that already operate on this deployment keep working: they become
-- ACTIVE with a 30-day cycle instead of silently falling into an expired trial.
update public.properties
   set subscription_status = 'ACTIVE',
       subscription_ends_at = now() + interval '30 days'
 where trial_ends_at is null
   and subscription_ends_at is null;

create index if not exists properties_subscription_status_idx
  on public.properties (subscription_status);

-- --------------------------------------------------- subscription guard

-- Partner staff can update their own property row (name, tax config, API key).
-- Billing columns are platform-owner territory: without this trigger an Owner
-- could grant themselves the PRO plan with the anon key from the browser.
create or replace function public.guard_property_subscription()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Platform owner edits, the SECURITY DEFINER admin RPCs, and trusted backend
  -- work (migrations, service role, SQL editor) carry no partner identity and
  -- pass through. Partners always arrive with a JWT, so auth.uid() is set.
  if auth.uid() is null or public.is_platform_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- Self-registration may state its own room capacity, but never a paid or
    -- never-expiring subscription: every new property starts on a 14-day trial.
    new.subscription_status := 'TRIAL';
    new.subscription_ends_at := null;
    new.trial_ends_at := least(
      coalesce(new.trial_ends_at, now() + interval '14 days'),
      now() + interval '14 days'
    );
    return new;
  end if;

  if new.subscription_plan is distinct from old.subscription_plan
     or new.extra_rooms is distinct from old.extra_rooms
     or new.subscription_status is distinct from old.subscription_status
     or new.trial_ends_at is distinct from old.trial_ends_at
     or new.subscription_ends_at is distinct from old.subscription_ends_at then
    raise exception 'FORBIDDEN: subscription fields are managed by the platform owner';
  end if;

  return new;
end;
$$;

drop trigger if exists properties_guard_subscription on public.properties;
create trigger properties_guard_subscription
  before insert or update on public.properties
  for each row execute function public.guard_property_subscription();

-- ------------------------------------------------------ onboarding defaults

-- Same body as 0015 plus the SaaS onboarding fields. The old 3-argument
-- signature is dropped first: keeping both overloads would make named-argument
-- calls (PostgREST / supabase-js) ambiguous. Defaults keep every existing
-- 3-argument call working unchanged.
drop function if exists public.bootstrap_property(text, text, text);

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

  select coalesce(nullif(trim(coalesce(p_full_name, '')), ''), split_part(coalesce(u.email, 'owner@hotel.local'), '@', 1)),
         coalesce(nullif(trim(coalesce(p_email, '')), ''), u.email, '')
    into v_full_name, v_email
    from auth.users u
   where u.id = v_uid;

  v_full_name := coalesce(nullif(trim(v_full_name), ''), 'Owner');
  v_email := coalesce(v_email, '');

  insert into public.staff (id, property_id, role_id, full_name, email)
  values (v_uid, v_property_id, v_owner_role_id, v_full_name, v_email);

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

-- ------------------------------------------------- platform owner RPCs

create or replace function public.admin_list_properties()
returns table (
  id uuid,
  name text,
  city text,
  subscription_plan text,
  extra_rooms integer,
  subscription_status text,
  trial_ends_at timestamptz,
  subscription_ends_at timestamptz,
  active_rooms bigint,
  monthly_reservations bigint,
  current_business_date date
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'FORBIDDEN';
  end if;

  return query
  select p.id,
         p.name,
         p.city,
         p.subscription_plan,
         p.extra_rooms,
         p.subscription_status,
         p.trial_ends_at,
         p.subscription_ends_at,
         -- Rooms drive the quota, so every physical room counts here (OOO too).
         (select count(*) from public.rooms r where r.property_id = p.id) as active_rooms,
         (select count(*)
            from public.reservations res
           where res.property_id = p.id
             and res.created_at >= date_trunc('month', now())) as monthly_reservations,
         p.current_business_date
    from public.properties p
   order by p.name;
end;
$$;

revoke all on function public.admin_list_properties() from public;
grant execute on function public.admin_list_properties() to authenticated;

create or replace function public.admin_update_property_subscription(
  p_property_id uuid,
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
  v_plan text := upper(btrim(coalesce(p_plan, '')));
  v_status text := upper(btrim(coalesce(p_status, '')));
  v_extra_rooms integer := coalesce(p_extra_rooms, 0);
  v_property public.properties;
begin
  if not public.is_platform_admin() then
    raise exception 'FORBIDDEN';
  end if;

  if v_plan not in ('STARTER', 'BASIC', 'GROWTH', 'STANDARD', 'PRO') then
    raise exception 'INVALID_PLAN';
  end if;
  if v_status not in ('TRIAL', 'ACTIVE', 'SUSPENDED') then
    raise exception 'INVALID_STATUS';
  end if;
  if v_extra_rooms < 0 then
    raise exception 'INVALID_EXTRA_ROOMS';
  end if;

  update public.properties
     set subscription_plan = v_plan,
         extra_rooms = v_extra_rooms,
         subscription_status = v_status,
         subscription_ends_at = p_ends_at
   where properties.id = p_property_id
  returning * into v_property;

  if v_property.id is null then
    raise exception 'PROPERTY_NOT_FOUND';
  end if;

  return jsonb_build_object(
    'property_id', v_property.id,
    'subscription_plan', v_property.subscription_plan,
    'extra_rooms', v_property.extra_rooms,
    'subscription_status', v_property.subscription_status,
    'subscription_ends_at', v_property.subscription_ends_at
  );
end;
$$;

revoke all on function public.admin_update_property_subscription(uuid, text, integer, text, timestamptz) from public;
grant execute on function public.admin_update_property_subscription(uuid, text, integer, text, timestamptz) to authenticated;

notify pgrst, 'reload schema';
