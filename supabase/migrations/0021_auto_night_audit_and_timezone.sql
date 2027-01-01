-- Release v1.13.1 — Manual vs Auto Night Audit mode and the Indonesian
-- timezone selector (WIB / WITA / WIT).
-- Apply after 0020 when upgrading an existing database.
--
--   1. properties.night_audit_mode — MANUAL (default) or AUTO
--   2. properties.timezone defaults to Asia/Jakarta and is limited to the three
--      Indonesian zones (constraint added only when the data allows it)
--   3. night_audits.run_by_label — 'Manual' or 'Auto System'
--   4. run_auto_night_audit_for_property() — idempotent, lock-guarded rollover
--      that never blocks on open cashier shifts or pending arrivals
--   5. run_due_auto_night_audits() — hourly sweep for every AUTO property
--   6. ensure_auto_night_audit() — auto-catch-up when morning staff opens the app
--   7. bootstrap_property() / admin_provision_property() accept the timezone and
--      the audit mode; current_business_date starts in the hotel's local time
--   8. Guarded pg_cron scheduling (skipped cleanly when pg_cron is not enabled)
--
-- Every statement is idempotent so the migration can be re-run safely.

-- ------------------------------------------------------- night audit mode

alter table public.properties
  add column if not exists night_audit_mode text not null default 'MANUAL';

alter table public.properties
  drop constraint if exists properties_night_audit_mode_check;
alter table public.properties
  add constraint properties_night_audit_mode_check
  check (night_audit_mode in ('MANUAL', 'AUTO'));

-- ------------------------------------------------------------- timezone

alter table public.properties
  alter column timezone set default 'Asia/Jakarta';

update public.properties
   set timezone = 'Asia/Jakarta'
 where timezone is null or btrim(timezone) = '';

-- The three Indonesian zones are the only supported values. Properties that
-- already carry another zone keep working untouched: the constraint is only
-- installed when every existing row is inside the allowed set.
do $$
begin
  if exists (
    select 1
      from public.properties
     where timezone not in ('Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura')
  ) then
    raise notice 'properties_timezone_check skipped — a property still uses an unsupported timezone';
    return;
  end if;

  alter table public.properties drop constraint if exists properties_timezone_check;
  alter table public.properties
    add constraint properties_timezone_check
    check (timezone in ('Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'));
end $$;

-- --------------------------------------------------- audit run label

alter table public.night_audits
  add column if not exists run_by_label text not null default 'Manual';

update public.night_audits
   set run_by_label = 'Manual'
 where run_by_label is null or btrim(run_by_label) = '';

-- ------------------------------------------- automatic night audit engine

-- Rolls the hotel day forward to the property's local midnight without asking
-- the morning staff for anything:
--   * one room-night charge per in-house stay, exactly like the manual audit
--   * NO no-show sweep — un-checked-in CONFIRMED arrivals stay on today's list
--     for Front Office
--   * open cashier shifts are never touched or blocked
--   * the audit row is stamped run_by_label = 'Auto System'
-- Concurrency: pg_advisory_xact_lock() on the property hash plus a row lock on
-- properties, so a cron tick and a staff request can never double-post a night.
create or replace function public.run_auto_night_audit_for_property(p_property_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prop public.properties;
  v_local_today date;
  v_business_date date;
  v_rooms_posted integer;
  v_total_rooms integer;
  v_occupied integer;
  v_occupancy numeric(6, 2);
  v_room_revenue numeric(14, 2);
  v_breakfast_revenue numeric(14, 2);
  v_arr numeric(14, 2);
  v_revpar numeric(14, 2);
  v_cashier jsonb;
  v_closed integer := 0;
  -- Safety net: a property suspended for months must not close hundreds of
  -- nights in a single call. The remaining days run on the next tick.
  v_max_days constant integer := 60;
begin
  if p_property_id is null then
    raise exception 'PROPERTY_REQUIRED';
  end if;

  perform pg_advisory_xact_lock(hashtext('auto_night_audit:' || p_property_id::text)::bigint);

  select * into v_prop
    from public.properties
   where id = p_property_id
   for update;

  if v_prop.id is null then
    raise exception 'PROPERTY_NOT_FOUND';
  end if;

  if v_prop.night_audit_mode <> 'AUTO' then
    return jsonb_build_object(
      'property_id', p_property_id,
      'mode', v_prop.night_audit_mode,
      'closed_days', 0,
      'ran', false,
      'reason', 'MODE_MANUAL',
      'current_business_date', v_prop.current_business_date
    );
  end if;

  if v_prop.subscription_status not in ('TRIAL', 'ACTIVE') then
    return jsonb_build_object(
      'property_id', p_property_id,
      'mode', v_prop.night_audit_mode,
      'closed_days', 0,
      'ran', false,
      'reason', 'SUBSCRIPTION_INACTIVE',
      'current_business_date', v_prop.current_business_date
    );
  end if;

  v_local_today := (now() at time zone coalesce(v_prop.timezone, 'Asia/Jakarta'))::date;
  v_prop.current_business_date := coalesce(v_prop.current_business_date, v_local_today);

  while v_prop.current_business_date < v_local_today and v_closed < v_max_days loop
    v_business_date := v_prop.current_business_date;

    -- 1. One room night per in-house stay, stamped with the closing date. The
    --    unique room-night index makes this a no-op when the night was posted.
    insert into public.folio_charges (
      property_id, reservation_id, category, description, quantity, unit_price,
      amount, tax_amount, folio_window, business_date, is_room_night_charge, posted_by
    )
    select r.property_id,
           r.id,
           'ROOM',
           format('Room charge 1 night(s) — %s%s',
                  coalesce(nullif(r.meal_plan_code, ''), 'RO'),
                  case when coalesce(r.breakfast_pax, 0) > 0
                       then format(' (%s pax)', r.breakfast_pax) else '' end),
           1,
           r.room_rate,
           round(r.room_total / greatest(r.nights, 1), 2),
           round((r.service_charge + r.pb1) / greatest(r.nights, 1), 2),
           'A',
           v_business_date,
           true,
           null
      from public.reservations r
     where r.property_id = p_property_id
       and r.status = 'IN_HOUSE'
       and not exists (
         select 1 from public.folio_charges fc
          where fc.reservation_id = r.id
            and fc.business_date = v_business_date
            and fc.is_room_night_charge = true
       );
    get diagnostics v_rooms_posted = row_count;

    -- 2. Manager Flash Report snapshot (same shape as the manual audit).
    select count(*) into v_total_rooms
      from public.rooms
     where property_id = p_property_id and status <> 'OUT_OF_ORDER';

    select count(*) into v_occupied
      from public.folio_charges fc
     where fc.property_id = p_property_id
       and fc.business_date = v_business_date
       and fc.is_room_night_charge = true;

    select coalesce(sum(fc.amount + fc.tax_amount - coalesce(r.breakfast_allocation, 0) / greatest(r.nights, 1)), 0),
           coalesce(sum(coalesce(r.breakfast_allocation, 0) / greatest(r.nights, 1)), 0)
      into v_room_revenue, v_breakfast_revenue
      from public.folio_charges fc
      join public.reservations r on r.id = fc.reservation_id
     where fc.property_id = p_property_id
       and fc.business_date = v_business_date
       and fc.is_room_night_charge = true;

    v_occupancy := case when v_total_rooms > 0
                        then round((v_occupied::numeric / v_total_rooms) * 100, 2) else 0 end;
    v_arr := case when v_occupied > 0 then round(v_room_revenue / v_occupied, 2) else 0 end;
    v_revpar := case when v_total_rooms > 0 then round(v_room_revenue / v_total_rooms, 2) else 0 end;

    select jsonb_build_object(
      'CASH', coalesce(sum(case when method = 'CASH' then amount else 0 end), 0),
      'QRIS', coalesce(sum(case when method = 'QRIS' then amount else 0 end), 0),
      'TRANSFER', coalesce(sum(case when method = 'TRANSFER' then amount else 0 end), 0),
      'EDC', coalesce(sum(case when method = 'EDC' then amount else 0 end), 0)
    ) into v_cashier
    from public.payments
    where property_id = p_property_id
      and business_date = v_business_date;

    insert into public.night_audits (
      property_id, business_date, rooms_posted, no_shows_marked,
      total_available_rooms, occupied_rooms, occupancy_rate,
      room_revenue_nett, breakfast_revenue_nett, arr, revpar,
      cashier_summary, created_by, run_by_label
    ) values (
      p_property_id, v_business_date, v_rooms_posted, 0,
      v_total_rooms, v_occupied, v_occupancy,
      v_room_revenue, v_breakfast_revenue, v_arr, v_revpar,
      v_cashier, null, 'Auto System'
    )
    on conflict (property_id, business_date) do nothing;

    -- 3. Roll the hotel day forward. The guard trigger only permits this
    --    because of the transaction-local flag set immediately above.
    perform set_config('app.allow_business_date_update', 'true', true);

    update public.properties
       set current_business_date = v_business_date + 1,
           updated_at = now()
     where id = p_property_id;

    v_prop.current_business_date := v_business_date + 1;
    v_closed := v_closed + 1;
  end loop;

  return jsonb_build_object(
    'property_id', p_property_id,
    'mode', v_prop.night_audit_mode,
    'closed_days', v_closed,
    'ran', v_closed > 0,
    'reason', case when v_closed > 0 then 'ROLLED_FORWARD' else 'UP_TO_DATE' end,
    'current_business_date', v_prop.current_business_date
  );
end;
$$;

revoke all on function public.run_auto_night_audit_for_property(uuid) from public, anon, authenticated;
grant execute on function public.run_auto_night_audit_for_property(uuid) to service_role;

-- Hourly sweep (pg_cron). One failing property never aborts the others.
create or replace function public.run_due_auto_night_audits()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row record;
  v_result jsonb;
  v_ran integer := 0;
  v_closed integer := 0;
  v_failed integer := 0;
begin
  for v_row in
    select p.id
      from public.properties p
     where p.night_audit_mode = 'AUTO'
       and p.subscription_status in ('TRIAL', 'ACTIVE')
       and (now() at time zone coalesce(p.timezone, 'Asia/Jakarta'))::date
           > coalesce(p.current_business_date, (now() at time zone coalesce(p.timezone, 'Asia/Jakarta'))::date)
     order by p.id
  loop
    begin
      v_result := public.run_auto_night_audit_for_property(v_row.id);
      if coalesce((v_result ->> 'ran')::boolean, false) then
        v_ran := v_ran + 1;
        v_closed := v_closed + coalesce((v_result ->> 'closed_days')::integer, 0);
      end if;
    exception when others then
      v_failed := v_failed + 1;
      raise warning 'auto night audit failed for property %: %', v_row.id, sqlerrm;
    end;
  end loop;

  return jsonb_build_object('properties_ran', v_ran, 'days_closed', v_closed, 'failed', v_failed);
end;
$$;

revoke all on function public.run_due_auto_night_audits() from public, anon, authenticated;
grant execute on function public.run_due_auto_night_audits() to service_role;

-- Auto-catch-up for the partner app: the first staff member that opens the app
-- after local midnight advances the business date. Idempotent, so the hourly
-- cron and this path never conflict.
create or replace function public.ensure_auto_night_audit()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_property_id uuid := public.current_property_id();
begin
  if v_property_id is null then
    return jsonb_build_object('ran', false, 'reason', 'NO_ACTIVE_PROPERTY', 'closed_days', 0);
  end if;

  return public.run_auto_night_audit_for_property(v_property_id);
end;
$$;

revoke all on function public.ensure_auto_night_audit() from public, anon;
grant execute on function public.ensure_auto_night_audit() to authenticated;

-- ------------------------------------------------- onboarding defaults

-- The v1.13.0 signature is dropped first: keeping both overloads would make
-- named-argument calls (PostgREST / supabase-js) ambiguous. Defaults keep every
-- existing caller working unchanged.
drop function if exists public.bootstrap_property(text, text, text, text, text, integer);

create or replace function public.bootstrap_property(
  p_name text,
  p_full_name text default null,
  p_email text default null,
  p_city text default null,
  p_plan text default 'STARTER',
  p_extra_rooms integer default 0,
  p_timezone text default 'Asia/Jakarta',
  p_night_audit_mode text default 'MANUAL'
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
  v_timezone text := coalesce(nullif(btrim(coalesce(p_timezone, '')), ''), 'Asia/Jakarta');
  v_night_audit_mode text := upper(btrim(coalesce(p_night_audit_mode, 'MANUAL')));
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

  if v_night_audit_mode not in ('MANUAL', 'AUTO') then
    raise exception 'INVALID_NIGHT_AUDIT_MODE';
  end if;

  if v_timezone not in ('Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura') then
    raise exception 'INVALID_TIMEZONE';
  end if;

  -- current_business_date is part of the INSERT on purpose: the
  -- protect_business_date() trigger fires on UPDATE only, so the first hotel
  -- day starts in the property's own timezone without any guard bypass.
  insert into public.properties (
    name, city, timezone, night_audit_mode, current_business_date,
    subscription_plan, extra_rooms, subscription_status, trial_ends_at,
    subscription_ends_at
  )
  values (
    trim(p_name),
    nullif(btrim(coalesce(p_city, '')), ''),
    v_timezone,
    v_night_audit_mode,
    (now() at time zone v_timezone)::date,
    v_plan,
    v_extra_rooms,
    'TRIAL',
    now() + interval '14 days',
    null
  )
  returning id into v_property_id;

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
    'timezone', v_timezone,
    'night_audit_mode', v_night_audit_mode,
    'subscription_plan', v_plan,
    'extra_rooms', v_extra_rooms,
    'subscription_status', 'TRIAL',
    'trial_ends_at', now() + interval '14 days'
  );
end;
$$;

revoke all on function public.bootstrap_property(text, text, text, text, text, integer, text, text) from public;
grant execute on function public.bootstrap_property(text, text, text, text, text, integer, text, text) to authenticated;

-- ------------------------------------------- platform owner assisted onboarding

drop function if exists public.admin_provision_property(uuid, text, text, text, text, text, integer, text, timestamptz);

create or replace function public.admin_provision_property(
  p_owner_user_id uuid,
  p_owner_full_name text,
  p_owner_email text,
  p_name text,
  p_city text,
  p_plan text,
  p_extra_rooms integer,
  p_status text,
  p_ends_at timestamptz,
  p_timezone text default 'Asia/Jakarta',
  p_night_audit_mode text default 'MANUAL'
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
  v_timezone text := coalesce(nullif(btrim(coalesce(p_timezone, '')), ''), 'Asia/Jakarta');
  v_night_audit_mode text := upper(btrim(coalesce(p_night_audit_mode, 'MANUAL')));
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
  if v_night_audit_mode not in ('MANUAL', 'AUTO') then
    raise exception 'INVALID_NIGHT_AUDIT_MODE';
  end if;
  if v_timezone not in ('Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura') then
    raise exception 'INVALID_TIMEZONE';
  end if;

  if v_status = 'TRIAL' then
    v_trial_ends_at := coalesce(p_ends_at, now() + interval '14 days');
    v_subscription_ends_at := null;
  else
    v_trial_ends_at := null;
    v_subscription_ends_at := coalesce(p_ends_at, now() + interval '30 days');
  end if;

  insert into public.properties (
    name, city, timezone, night_audit_mode, current_business_date,
    subscription_plan, extra_rooms, subscription_status, trial_ends_at,
    subscription_ends_at
  )
  values (
    trim(p_name),
    nullif(btrim(coalesce(p_city, '')), ''),
    v_timezone,
    v_night_audit_mode,
    (now() at time zone v_timezone)::date,
    v_plan,
    v_extra_rooms,
    v_status,
    v_trial_ends_at,
    v_subscription_ends_at
  )
  returning id into v_property_id;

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
    'timezone', v_timezone,
    'night_audit_mode', v_night_audit_mode,
    'subscription_plan', v_plan,
    'extra_rooms', v_extra_rooms,
    'subscription_status', v_status,
    'trial_ends_at', v_trial_ends_at,
    'subscription_ends_at', v_subscription_ends_at
  );
end;
$$;

revoke all on function public.admin_provision_property(uuid, text, text, text, text, text, integer, text, timestamptz, text, text) from public;
grant execute on function public.admin_provision_property(uuid, text, text, text, text, text, integer, text, timestamptz, text, text) to authenticated;

-- -------------------------------------------------------------- pg_cron

-- Minute 05 of every hour covers WIT (UTC+9), WITA (UTC+8) and WIB (UTC+7)
-- midnight within one hour. The whole block is guarded: a Supabase project
-- without pg_cron keeps working through ensure_auto_night_audit().
do $$
declare
  v_job_id bigint;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron is not enabled — auto night audit runs on app open (ensure_auto_night_audit)';
    return;
  end if;

  select jobid into v_job_id from cron.job where jobname = 'auto-night-audit-hourly' limit 1;
  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'auto-night-audit-hourly',
    '5 * * * *',
    'select public.run_due_auto_night_audits();'
  );
exception when others then
  raise notice 'pg_cron scheduling skipped: %', sqlerrm;
end $$;

notify pgrst, 'reload schema';
