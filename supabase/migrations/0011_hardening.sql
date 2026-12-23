-- Release v1.7.1 — Financial integrity & security hardening.
-- Apply after 0010 when upgrading an existing database.
--
--   1. Posting-date lock validates OLD and NEW business dates on UPDATE
--   2. properties.current_business_date protected by a guard trigger
--   3. RLS aligned with server actions (fo.actions / finance.verify)
--   4. Privilege hardening for internal RPCs and audit tables
--   5. Channel-manager bookings land in the OTA segment with ota_name
--   6. Index for property + status + check-out reporting paths
--
-- Every statement is idempotent so the migration can be re-run safely.

-- ------------------------------------------------ posting date lock (v1.7.1)

-- On UPDATE both the old and the new business date are checked: a row can no
-- longer be backdated out of a closed day by moving business_date forward.
create or replace function public.enforce_posting_date_lock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_property public.properties;
  v_old_business_date date;
  v_new_business_date date;
  v_shift_verified boolean := false;
begin
  if tg_op = 'INSERT' then
    select * into v_property from public.properties where id = new.property_id;
    if v_property.id is null then
      raise exception 'PROPERTY_NOT_FOUND';
    end if;

    if new.business_date is null then
      new.business_date := v_property.current_business_date;
    end if;
    if new.business_date < v_property.current_business_date then
      raise exception 'POSTING_DATE_LOCKED' using errcode = 'P0001';
    end if;

    if tg_table_name = 'payments' and new.shift_id is not null then
      select exists (
        select 1 from public.shifts s where s.id = new.shift_id and s.status = 'VERIFIED'
      ) into v_shift_verified;
      if v_shift_verified then
        raise exception 'POSTING_DATE_LOCKED' using errcode = 'P0001';
      end if;
    end if;

    return new;
  end if;

  select * into v_property from public.properties where id = old.property_id;
  v_old_business_date := coalesce(
    old.business_date,
    (old.created_at at time zone coalesce(v_property.timezone, 'Asia/Jakarta'))::date
  );

  if v_old_business_date < v_property.current_business_date then
    raise exception 'POSTING_DATE_LOCKED' using errcode = 'P0001';
  end if;

  if tg_op = 'UPDATE' then
    v_new_business_date := coalesce(new.business_date, v_old_business_date);
    if v_new_business_date < v_property.current_business_date then
      raise exception 'POSTING_DATE_LOCKED' using errcode = 'P0001';
    end if;
  end if;

  if tg_table_name = 'payments' and old.shift_id is not null then
    select exists (
      select 1 from public.shifts s where s.id = old.shift_id and s.status = 'VERIFIED'
    ) into v_shift_verified;
    if v_shift_verified then
      raise exception 'POSTING_DATE_LOCKED' using errcode = 'P0001';
    end if;
  end if;

  if tg_op = 'UPDATE' and tg_table_name = 'payments' and new.shift_id is not null then
    select exists (
      select 1 from public.shifts s where s.id = new.shift_id and s.status = 'VERIFIED'
    ) into v_shift_verified;
    if v_shift_verified then
      raise exception 'POSTING_DATE_LOCKED' using errcode = 'P0001';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists folio_charges_posting_date_lock on public.folio_charges;
create trigger folio_charges_posting_date_lock
  before insert or update or delete on public.folio_charges
  for each row execute function public.enforce_posting_date_lock();

drop trigger if exists payments_posting_date_lock on public.payments;
create trigger payments_posting_date_lock
  before insert or update or delete on public.payments
  for each row execute function public.enforce_posting_date_lock();

revoke all on function public.enforce_posting_date_lock() from public;
grant execute on function public.enforce_posting_date_lock() to authenticated, anon;

-- ------------------------------------- protect properties.current_business_date

-- Only Night Audit may roll the hotel day forward. The RPC flips the
-- transaction-local flag app.allow_business_date_update right before the update.
create or replace function public.protect_business_date()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.current_business_date is distinct from old.current_business_date
     and coalesce(current_setting('app.allow_business_date_update', true), 'false') <> 'true' then
    raise exception 'BUSINESS_DATE_UPDATE_FORBIDDEN' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists properties_protect_business_date on public.properties;
create trigger properties_protect_business_date
  before update on public.properties
  for each row execute function public.protect_business_date();

revoke all on function public.protect_business_date() from public;

-- --------------------------------------------------- atomic night audit (v1.7.1)

create or replace function public.run_night_audit()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_property_id uuid := public.current_property_id();
  v_business_date date;
  v_rooms_posted integer := 0;
  v_no_shows integer := 0;
  v_total_rooms integer := 0;
  v_occupied integer := 0;
  v_occupancy numeric(6, 2) := 0;
  v_room_revenue numeric(14, 2) := 0;
  v_breakfast_revenue numeric(14, 2) := 0;
  v_arr numeric(14, 2) := 0;
  v_revpar numeric(14, 2) := 0;
  v_cashier jsonb;
  v_audit public.night_audits;
begin
  if v_property_id is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if not public.has_permission('night_audit') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select current_business_date into v_business_date
    from public.properties
   where id = v_property_id
   for update;

  if exists (
    select 1 from public.night_audits
     where property_id = v_property_id and business_date = v_business_date
  ) then
    raise exception 'NIGHT_AUDIT_ALREADY_RUN';
  end if;

  -- 1. One room night charge per in-house stay, in Folio A, stamped with the
  --    closing business date. Breakfast stays inside the unified package line.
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
         auth.uid()
    from public.reservations r
   where r.property_id = v_property_id
     and r.status = 'IN_HOUSE'
     and not exists (
       select 1 from public.folio_charges fc
        where fc.reservation_id = r.id
          and fc.business_date = v_business_date
          and fc.is_room_night_charge = true
     );
  get diagnostics v_rooms_posted = row_count;

  -- 2. Unhandled confirmed arrivals for the closing day become no-shows so the
  --    next business date starts with a clean arrival list.
  update public.reservations
     set status = 'NO_SHOW'
   where property_id = v_property_id
     and status = 'CONFIRMED'
     and check_in <= v_business_date;
  get diagnostics v_no_shows = row_count;

  -- 3. Manager Flash Report snapshot.
  select count(*) into v_total_rooms
    from public.rooms
   where property_id = v_property_id and status <> 'OUT_OF_ORDER';

  select count(*) into v_occupied
    from public.folio_charges fc
   where fc.property_id = v_property_id
     and fc.business_date = v_business_date
     and fc.is_room_night_charge = true;

  select coalesce(sum(fc.amount + fc.tax_amount - coalesce(r.breakfast_allocation, 0) / greatest(r.nights, 1)), 0),
         coalesce(sum(coalesce(r.breakfast_allocation, 0) / greatest(r.nights, 1)), 0)
    into v_room_revenue, v_breakfast_revenue
    from public.folio_charges fc
    join public.reservations r on r.id = fc.reservation_id
   where fc.property_id = v_property_id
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
  where property_id = v_property_id
    and business_date = v_business_date;

  insert into public.night_audits (
    property_id, business_date, rooms_posted, no_shows_marked,
    total_available_rooms, occupied_rooms, occupancy_rate,
    room_revenue_nett, breakfast_revenue_nett, arr, revpar,
    cashier_summary, created_by
  ) values (
    v_property_id, v_business_date, v_rooms_posted, v_no_shows,
    v_total_rooms, v_occupied, v_occupancy,
    v_room_revenue, v_breakfast_revenue, v_arr, v_revpar,
    v_cashier, auth.uid()
  ) returning * into v_audit;

  -- 4. Roll the hotel day forward. The guard trigger only permits this because
  --    of the transaction-local flag set immediately above.
  perform set_config('app.allow_business_date_update', 'true', true);

  update public.properties
     set current_business_date = v_business_date + 1,
         updated_at = now()
   where id = v_property_id;

  return jsonb_build_object(
    'id', v_audit.id,
    'business_date', v_audit.business_date,
    'rooms_posted', v_audit.rooms_posted,
    'no_shows_marked', v_audit.no_shows_marked,
    'total_available_rooms', v_audit.total_available_rooms,
    'occupied_rooms', v_audit.occupied_rooms,
    'occupancy_rate', v_audit.occupancy_rate,
    'room_revenue_nett', v_audit.room_revenue_nett,
    'breakfast_revenue_nett', v_audit.breakfast_revenue_nett,
    'arr', v_audit.arr,
    'revpar', v_audit.revpar,
    'cashier_summary', v_audit.cashier_summary
  );
end;
$$;

revoke all on function public.run_night_audit() from public;
grant execute on function public.run_night_audit() to authenticated;

-- ------------------------------------------------ RLS aligned with actions

-- Server actions run with the authenticated role, so the policies must accept
-- the action permissions that gate those screens.
drop policy if exists reservations_update on public.reservations;
create policy reservations_update on public.reservations
  for update to authenticated
  using (
    property_id = public.current_property_id()
    and (public.has_permission('today') or public.has_permission('fo.actions'))
  )
  with check (
    property_id = public.current_property_id()
    and (public.has_permission('today') or public.has_permission('fo.actions'))
  );

drop policy if exists guests_update on public.guests;
create policy guests_update on public.guests
  for update to authenticated
  using (
    property_id = public.current_property_id()
    and (public.has_permission('today') or public.has_permission('fo.actions'))
  )
  with check (
    property_id = public.current_property_id()
    and (public.has_permission('today') or public.has_permission('fo.actions'))
  );

drop policy if exists shifts_update on public.shifts;
create policy shifts_update on public.shifts
  for update to authenticated
  using (
    property_id = public.current_property_id()
    and (public.has_permission('finance') or public.has_permission('finance.verify'))
  )
  with check (
    property_id = public.current_property_id()
    and (public.has_permission('finance') or public.has_permission('finance.verify'))
  );

-- --------------------------------------------------- privilege hardening

-- cm_resolve_property is an internal helper: the API routes only call cm_ari /
-- cm_ingest_booking, which resolve the property as the SECURITY DEFINER owner.
revoke all on function public.cm_resolve_property(text, uuid) from public, anon;
grant execute on function public.cm_resolve_property(text, uuid) to service_role;

revoke all on public.addon_items, public.room_moves, public.reservation_change_logs from anon;

-- -------------------------------------- channel manager: OTA segment (v1.7.1)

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
      check_in, check_out, nights,
      adults, children, source, ota_name, segment, status,
      room_rate, room_total, service_charge, pb1, total_amount,
      notes, external_ref
    ) values (
      v_property_id, v_code, v_guest_id, v_room_id, v_room_type.id,
      v_check_in, v_check_out, v_nights,
      greatest(coalesce((p_payload ->> 'adults')::integer, 1), 1),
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
      'log_id', v_log_id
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

-- ------------------------------------------------------------ performance

create index if not exists reservations_property_status_checkout_idx
  on public.reservations (property_id, status, check_out);
