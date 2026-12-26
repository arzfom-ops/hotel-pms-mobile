-- Release v1.10 — Rate Plan vs Meal Plan vs Market Segment alignment.
-- Apply after 0014 when upgrading an existing database.
--
--   1. rate_plans.default_segment: optional Market Segment suggested by a plan
--   2. reservations.rate_plan_code: snapshot for Folio, Invoice and Reports
--   3. Default commercial Rate Plans (BAR / CORP / PROMO) for every property
--   4. bootstrap_property() seeds the same commercial plans for new properties
--   5. cm_ingest_booking() accepts an optional meal plan code / breakfast pax
--
-- Every statement is idempotent so the migration can be re-run safely.

-- ------------------------------------------------------- rate plan segment

alter table public.rate_plans add column if not exists default_segment text;

-- Stored in the same uppercase vocabulary as properties.default_segment and
-- reservations.segment so the client can map it straight to a Market Segment.
alter table public.rate_plans drop constraint if exists rate_plans_default_segment_check;
alter table public.rate_plans
  add constraint rate_plans_default_segment_check
  check (
    default_segment is null
    or default_segment in (
      'WALK_IN',
      'INDIVIDUAL',
      'CORPORATE',
      'GOVERNMENT',
      'OTA',
      'TRAVEL_AGENT',
      'VIP'
    )
  );

-- --------------------------------------------- reservation rate plan snapshot

alter table public.reservations add column if not exists rate_plan_code text;

update public.reservations r
   set rate_plan_code = rp.code
  from public.rate_plans rp
 where rp.id = r.rate_plan_id
   and r.rate_plan_code is null;

create index if not exists reservations_rate_plan_idx
  on public.reservations (property_id, rate_plan_code)
  where rate_plan_code is not null;

-- ------------------------------------------------- default commercial plans

insert into public.rate_plans
  (property_id, code, name, modifier_type, modifier_value, room_type_id, default_segment, is_active)
select p.id, v.code, v.name, v.modifier_type, v.modifier_value, null, v.default_segment, true
  from public.properties p
 cross join (
   values
     ('BAR',   'BAR — Publish / Normal',     'PERCENT', 0::numeric,   null::text),
     ('CORP',  'Corporate — Diskon 10%',     'PERCENT', -10::numeric, 'CORPORATE'),
     ('PROMO', 'Promo / Diskon 15%',         'PERCENT', -15::numeric, null::text)
 ) as v(code, name, modifier_type, modifier_value, default_segment)
on conflict (property_id, code) do nothing;

-- ------------------------------------------------------ onboarding defaults

-- Identical to the 0006 definition, plus the three commercial Rate Plans.
-- Room Only / Room Breakfast stay in meal_plans only, never in rate_plans.
create or replace function public.bootstrap_property(
  p_name text,
  p_full_name text default null,
  p_email text default null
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

  insert into public.properties (name) values (trim(p_name)) returning id into v_property_id;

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

  return jsonb_build_object('property_id', v_property_id, 'created', true);
end;
$$;

revoke all on function public.bootstrap_property(text, text, text) from public;
grant execute on function public.bootstrap_property(text, text, text) to authenticated;

-- ---------------------------------------- channel manager meal plan payload

-- Same body as 0011, plus an optional `meal_plan_code` / `breakfast_pax` in the
-- OTA payload. When the plan includes breakfast and the payload omits the pax,
-- adults are used as a sensible default instead of hardcoding RO / 0.
create or replace function public.cm_ingest_booking(
  p_key text,
  p_payload jsonb,
  p_property_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_property_id uuid := public.cm_resolve_property(p_key, p_property_id);
  v_log_id uuid;
  v_prop public.properties;
  v_room_type public.room_types;
  v_room_id uuid;
  v_guest_id uuid;
  v_reservation_id uuid;
  v_code text;
  v_nights integer;
  v_check_in date;
  v_check_out date;
  v_rate numeric(12, 2);
  v_room_total numeric(12, 2);
  v_service numeric(12, 2) := 0;
  v_pb1 numeric(12, 2) := 0;
  v_total numeric(12, 2);
  v_base numeric(12, 2);
  v_divisor numeric;
  v_ota_name text;
  v_adults integer;
  v_meal_plan public.meal_plans;
  v_meal_plan_code text;
  v_breakfast_pax integer;
  v_breakfast_rate numeric(12, 2) := 0;
  v_breakfast_allocation numeric(12, 2) := 0;
  v_rate_plan public.rate_plans;
begin
  insert into public.channel_webhook_logs (property_id, event_type, payload, status)
  values (v_property_id,
          coalesce(p_payload ->> 'event_type', 'booking.created'),
          coalesce(p_payload, '{}'::jsonb),
          'RECEIVED')
  returning id into v_log_id;

  begin
    if v_property_id is null then
      raise exception 'INVALID_API_KEY';
    end if;

    select * into v_prop from public.properties where id = v_property_id;

    if coalesce(p_payload ->> 'guest_name', '') = '' then
      raise exception 'guest_name is required';
    end if;
    if (p_payload ->> 'check_in') is null or (p_payload ->> 'check_out') is null then
      raise exception 'check_in and check_out are required';
    end if;

    v_check_in := (p_payload ->> 'check_in')::date;
    v_check_out := (p_payload ->> 'check_out')::date;
    if v_check_out <= v_check_in then
      raise exception 'check_out must be after check_in';
    end if;
    v_nights := v_check_out - v_check_in;

    if coalesce(p_payload ->> 'external_id', '') <> '' then
      select id, code into v_reservation_id, v_code
        from public.reservations
       where property_id = v_property_id
         and external_ref = p_payload ->> 'external_id'
       limit 1;
      if v_reservation_id is not null then
        update public.channel_webhook_logs
           set status = 'DUPLICATE', reservation_id = v_reservation_id
         where id = v_log_id;
        return jsonb_build_object(
          'reservation_id', v_reservation_id,
          'code', v_code,
          'status', 'DUPLICATE',
          'log_id', v_log_id
        );
      end if;
    end if;

    select * into v_room_type
      from public.room_types
     where property_id = v_property_id
       and (code = coalesce(p_payload ->> 'room_type_code', '')
            or name = coalesce(p_payload ->> 'room_type_code', ''))
     limit 1;
    if v_room_type.id is null then
      raise exception 'unknown room_type_code: %', coalesce(p_payload ->> 'room_type_code', '(missing)');
    end if;

    v_adults := greatest(coalesce((p_payload ->> 'adults')::integer, 1), 1);
    v_rate := coalesce((p_payload ->> 'room_rate')::numeric, v_room_type.base_rate);
    if v_rate <= 0 then
      raise exception 'room_rate must be greater than zero';
    end if;

    if coalesce(p_payload ->> 'room_number', '') <> '' then
      select id into v_room_id
        from public.rooms
       where property_id = v_property_id
         and room_number = p_payload ->> 'room_number'
         and status <> 'OUT_OF_ORDER'
         and not exists (
           select 1 from public.reservations r
            where r.room_id = public.rooms.id
              and r.status in ('CONFIRMED', 'IN_HOUSE')
              and r.check_in < v_check_out
              and v_check_in < r.check_out
         )
       limit 1;
    end if;

    if v_room_id is null then
      select id into v_room_id
        from public.rooms
       where property_id = v_property_id
         and room_type_id = v_room_type.id
         and status <> 'OUT_OF_ORDER'
         and not exists (
           select 1 from public.reservations r
            where r.room_id = public.rooms.id
              and r.status in ('CONFIRMED', 'IN_HOUSE')
              and r.check_in < v_check_out
              and v_check_in < r.check_out
         )
       order by floor, room_number
       limit 1;
    end if;

    if v_room_id is null then
      raise exception 'no available room for room type %', v_room_type.code;
    end if;

    v_room_total := round(v_rate * v_nights, 2);
    if v_prop.tax_mode = 'INCLUSIVE' then
      v_total := v_room_total;
      v_divisor := (1 + case when v_prop.service_charge_enabled then v_prop.service_charge_rate else 0 end / 100)
                   * (1 + v_prop.pb1_rate / 100);
      v_base := round(v_total / v_divisor, 2);
      v_service := round(v_base * (case when v_prop.service_charge_enabled then v_prop.service_charge_rate else 0 end) / 100, 2);
      v_pb1 := round((v_base + v_service) * v_prop.pb1_rate / 100, 2);
      v_room_total := v_base;
    else
      v_service := round(v_room_total * (case when v_prop.service_charge_enabled then v_prop.service_charge_rate else 0 end) / 100, 2);
      v_pb1 := round((v_room_total + v_service) * v_prop.pb1_rate / 100, 2);
      v_total := v_room_total + v_service + v_pb1;
    end if;

    -- The channel/source identifies the OTA; fall back to the literal 'OTA'.
    v_ota_name := coalesce(
      nullif(p_payload ->> 'ota_name', ''),
      nullif(p_payload ->> 'channel', ''),
      nullif(p_payload ->> 'source', ''),
      'OTA'
    );

    -- Optional commercial rate plan from the payload (code only).
    if coalesce(p_payload ->> 'rate_plan_code', '') <> '' then
      select * into v_rate_plan
        from public.rate_plans
       where property_id = v_property_id
         and code = upper(p_payload ->> 'rate_plan_code')
         and is_active
         and (room_type_id is null or room_type_id = v_room_type.id)
       limit 1;
    end if;

    -- Optional meal plan. An unknown or missing code falls back to the property
    -- default, preserving the pre-v1.10 RO behaviour for older integrations.
    v_meal_plan_code := upper(coalesce(nullif(btrim(coalesce(p_payload ->> 'meal_plan_code', '')), ''), 'RO'));
    select * into v_meal_plan
      from public.meal_plans
     where property_id = v_property_id
       and code = v_meal_plan_code
     limit 1;
    if v_meal_plan.id is null then
      select * into v_meal_plan
        from public.meal_plans
       where property_id = v_property_id
         and is_default
       limit 1;
    end if;
    v_meal_plan_code := coalesce(v_meal_plan.code, 'RO');

    if v_meal_plan.includes_breakfast then
      v_breakfast_pax := greatest(
        coalesce(nullif(btrim(coalesce(p_payload ->> 'breakfast_pax', '')), '')::integer, v_adults),
        0
      );
      v_breakfast_rate := coalesce(v_meal_plan.breakfast_rate_per_pax, 0);
      v_breakfast_allocation := least(
        v_total,
        round(v_breakfast_rate * v_breakfast_pax * v_nights, 2)
      );
    else
      v_breakfast_pax := 0;
    end if;

    select id into v_guest_id
      from public.guests
     where property_id = v_property_id
       and ((p_payload ->> 'guest_phone') is not null and phone = p_payload ->> 'guest_phone')
     limit 1;

    if v_guest_id is null then
      insert into public.guests (property_id, full_name, phone, email)
      values (v_property_id,
              p_payload ->> 'guest_name',
              nullif(p_payload ->> 'guest_phone', ''),
              nullif(p_payload ->> 'guest_email', ''))
      returning id into v_guest_id;
    end if;

    v_code := 'BKG-' || upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 8));

    insert into public.reservations (
      property_id, code, guest_id, room_id, room_type_id,
      rate_plan_id, rate_plan_code,
      meal_plan_id, meal_plan_code, breakfast_pax,
      breakfast_rate_per_pax, breakfast_allocation,
      check_in, check_out, nights,
      adults, children, source, ota_name, segment, status,
      room_rate, room_total, service_charge, pb1, total_amount,
      notes, external_ref
    ) values (
      v_property_id, v_code, v_guest_id, v_room_id, v_room_type.id,
      v_rate_plan.id, v_rate_plan.code,
      v_meal_plan.id, v_meal_plan_code, v_breakfast_pax,
      v_breakfast_rate, v_breakfast_allocation,
      v_check_in, v_check_out, v_nights,
      v_adults,
      greatest(coalesce((p_payload ->> 'children')::integer, 0), 0),
      'OTA', v_ota_name, 'OTA', 'CONFIRMED',
      v_rate, v_room_total, v_service, v_pb1, v_total,
      nullif(p_payload ->> 'notes', ''), nullif(p_payload ->> 'external_id', '')
    ) returning id into v_reservation_id;

    -- Room revenue is posted night-by-night by run_night_audit(); only the
    -- channel collection (and its receivable) is recorded at booking time.
    insert into public.payments (property_id, reservation_id, method, amount, reference, notes)
    values (v_property_id, v_reservation_id, 'OTA_COLLECT', v_total, v_ota_name,
            'Collected by channel — awaiting settlement');

    insert into public.ota_receivables (property_id, reservation_id, ota_name, amount, status)
    values (v_property_id, v_reservation_id, v_ota_name, v_total, 'UNSETTLED');

    update public.channel_webhook_logs
       set status = 'PROCESSED', reservation_id = v_reservation_id
     where id = v_log_id;

    return jsonb_build_object(
      'reservation_id', v_reservation_id,
      'code', v_code,
      'status', 'CONFIRMED',
      'log_id', v_log_id,
      'meal_plan_code', v_meal_plan_code,
      'breakfast_pax', v_breakfast_pax
    );
  exception when others then
    update public.channel_webhook_logs
       set status = 'FAILED', error = sqlerrm
     where id = v_log_id;
    raise;
  end;
end;
$$;

revoke all on function public.cm_ingest_booking(text, jsonb, uuid) from public;
grant execute on function public.cm_ingest_booking(text, jsonb, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
