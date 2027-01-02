-- Release v1.14.3 — Night Audit posts the exact per-night rate of the closing
-- business date instead of the stay average.
-- Apply after 0024 when upgrading an existing database.
--
--   v1.14.2 posted `room_total / nights` for every night, so a stay sold as
--   Rp 350.000 on Friday and Rp 250.000 on Saturday posted Rp 300.000 twice and
--   every Manager Flash Report night looked identical. The two Night Audit
--   writers now resolve the price of the closing night:
--
--   1. public.reservation_night_rate(reservation, business_date) — exact ISO
--      date match inside reservations.nightly_rates, then the positional night
--      index (business_date - check_in), then the flat fallback
--      coalesce(room_rate, round(room_total / greatest(nights, 1), 2)).
--   2. The nightly amount is the stay's net room share scaled by that night's
--      rate, so the sum of the posted nights still equals reservations.room_total
--      and a uniform stay posts exactly what v1.14.2 posted.
--   3. service_charge + pb1 are split with the same night share, so the folio
--      tax column follows the night price too.
--   4. Rp 0 nights (complimentary / house use) stay Rp 0 and keep being counted
--      by zero_rate_nights; the Manager Flash Report aggregates
--      (room_revenue_nett, breakfast_revenue_nett, arr, revpar) are unchanged.
--
-- Every statement is idempotent so the migration can be re-run safely.

-- ------------------------------------------- exact price of one hotel night

create or replace function public.reservation_night_rate(
  p_reservation public.reservations,
  p_business_date date
)
returns numeric
language sql
immutable
set search_path = public
as $$
  select coalesce(
    case
      when jsonb_typeof(p_reservation.nightly_rates) = 'array' then coalesce(
        -- 1a. Stored breakdown keyed by ISO date.
        (
          select round((entry ->> 'rate')::numeric, 2)
            from jsonb_array_elements(p_reservation.nightly_rates) as entry
           where jsonb_typeof(entry) = 'object'
             and entry ->> 'date' = p_business_date::text
             and entry ->> 'rate' ~ '^-?[0-9]+(\.[0-9]+)?$'
           limit 1
        ),
        -- 1b. Positional breakdown (night index counted from check_in), which
        --     also covers arrays of bare numbers.
        (
          select round(
                   case
                     when jsonb_typeof(entry) = 'object' then (entry ->> 'rate')::numeric
                     else (entry #>> '{}')::numeric
                   end, 2)
            from jsonb_array_elements(p_reservation.nightly_rates)
                 with ordinality as t(entry, position)
           where t.position = (p_business_date - p_reservation.check_in) + 1
             and case
                   when jsonb_typeof(entry) = 'object'
                     then entry ->> 'rate' ~ '^-?[0-9]+(\.[0-9]+)?$'
                   else jsonb_typeof(entry) = 'number'
                 end
           limit 1
        )
      )
    end,
    -- 2. Flat-rate stay, or an overstay past the end of the breakdown.
    coalesce(
      p_reservation.room_rate,
      round(coalesce(p_reservation.room_total, 0) / greatest(p_reservation.nights, 1), 2)
    )
  );
$$;

comment on function public.reservation_night_rate(public.reservations, date) is
  'Net room price of one hotel night: nightly_rates date match, then night index, then the flat fallback.';

revoke all on function public.reservation_night_rate(public.reservations, date) from public, anon;
grant execute on function public.reservation_night_rate(public.reservations, date)
  to authenticated, service_role;

-- ------------------------------------------------ manual night audit (v1.14.3)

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
  v_zero_rate_nights integer := 0;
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
  --    closing business date and priced at that night's own rate. Breakfast
  --    stays inside the unified package line.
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
         night.night_rate,
         round(night.net_share * night.share, 2),
         round(night.tax_share * night.share, 2),
         'A',
         v_business_date,
         true,
         auth.uid()
    from public.reservations r
    cross join lateral (
      select priced.night_rate,
             priced.share,
             coalesce(r.room_total, 0) / greatest(r.nights, 1) as net_share,
             (coalesce(r.service_charge, 0) + coalesce(r.pb1, 0)) / greatest(r.nights, 1) as tax_share
        from (
          select
            public.reservation_night_rate(r, v_business_date) as night_rate,
            case
              when coalesce(r.room_rate,
                            round(coalesce(r.room_total, 0) / greatest(r.nights, 1), 2)) > 0
                then public.reservation_night_rate(r, v_business_date)
                     / coalesce(r.room_rate,
                                round(coalesce(r.room_total, 0) / greatest(r.nights, 1), 2))
              else 1
            end as share
        ) as priced
    ) as night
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

  select count(*) into v_zero_rate_nights
    from public.folio_charges fc
   where fc.property_id = v_property_id
     and fc.business_date = v_business_date
     and fc.is_room_night_charge = true
     and coalesce(fc.amount, 0) = 0
     and coalesce(fc.tax_amount, 0) = 0;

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
    'zero_rate_nights', v_zero_rate_nights,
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

-- -------------------------------------- auto night audit (same v1.14.3 rules)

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
  v_zero_rate_nights integer := 0;
  v_zero_rate_total integer := 0;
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

    -- 1. One room night per in-house stay, stamped with the closing date and
    --    priced at that night's own rate. The unique room-night index makes
    --    this a no-op when the night was posted.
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
           night.night_rate,
           round(night.net_share * night.share, 2),
           round(night.tax_share * night.share, 2),
           'A',
           v_business_date,
           true,
           null
      from public.reservations r
      cross join lateral (
        select priced.night_rate,
               priced.share,
               coalesce(r.room_total, 0) / greatest(r.nights, 1) as net_share,
               (coalesce(r.service_charge, 0) + coalesce(r.pb1, 0)) / greatest(r.nights, 1) as tax_share
          from (
            select
              public.reservation_night_rate(r, v_business_date) as night_rate,
              case
                when coalesce(r.room_rate,
                              round(coalesce(r.room_total, 0) / greatest(r.nights, 1), 2)) > 0
                  then public.reservation_night_rate(r, v_business_date)
                       / coalesce(r.room_rate,
                                  round(coalesce(r.room_total, 0) / greatest(r.nights, 1), 2))
                else 1
              end as share
          ) as priced
      ) as night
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

    select count(*) into v_zero_rate_nights
      from public.folio_charges fc
     where fc.property_id = p_property_id
       and fc.business_date = v_business_date
       and fc.is_room_night_charge = true
       and coalesce(fc.amount, 0) = 0
       and coalesce(fc.tax_amount, 0) = 0;
    v_zero_rate_total := v_zero_rate_total + v_zero_rate_nights;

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
    'zero_rate_nights', v_zero_rate_total,
    'current_business_date', v_prop.current_business_date
  );
end;
$$;

revoke all on function public.run_auto_night_audit_for_property(uuid) from public, anon, authenticated;
grant execute on function public.run_auto_night_audit_for_property(uuid) to service_role;

notify pgrst, 'reload schema';
