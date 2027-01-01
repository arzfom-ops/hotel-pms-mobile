-- Release v1.14.0 — Repeater guest signature reuse, full Market Segment CRUD
-- with a zero-rate flag, and hospitality-standard Folio Void & Rebate.
-- Apply after 0022 when upgrading an existing database.
--
--   1. reservations.signature_reused_from / signature_verified_by — a repeater
--      guest keeps the signature already on file, so no duplicate PNG is
--      uploaded to Storage; the FO staff member who verified the physical ID is
--      recorded next to the reservation the signature came from.
--   2. public.get_guest_latest_signature() — latest signature on file for a
--      guest inside the caller's property.
--   3. public.market_segments — per-property segment master data (label, hint,
--      allow_zero_rate, active flag) so Owners can create, edit and delete
--      every segment, including the seven defaults. Deleting a segment that is
--      still referenced by a reservation raises SEGMENT_IN_USE.
--   4. reservations.segment / properties.default_segment / rate_plans.default_segment
--      stop being closed vocabularies so custom segments are usable.
--   5. run_night_audit() and run_auto_night_audit_for_property() post Rp 0
--      room nights cleanly (complimentary / house use) and report how many
--      zero-rate nights they closed.
--   6. folio_charges void/rebate audit columns plus void_folio_charge() and
--      rebate_folio_charge() — charges are never hard-deleted, past business
--      dates are adjusted with a negative rebate row instead of a void.
--
-- Every statement is idempotent so the migration can be re-run safely.

-- ------------------------------------------------ 1. repeater signature audit

alter table public.reservations
  add column if not exists signature_reused_from uuid
    references public.reservations (id) on delete set null,
  add column if not exists signature_verified_by uuid;

comment on column public.reservations.signature_reused_from is
  'Reservation whose signature_path was reused for this check-in (repeater guest).';
comment on column public.reservations.signature_verified_by is
  'Staff member who verified the guest physical ID before reusing a stored signature.';

create index if not exists reservations_signature_reused_idx
  on public.reservations (signature_reused_from)
  where signature_reused_from is not null;

-- Repeater lookup path: latest signature of one guest inside one property.
create index if not exists reservations_guest_signature_idx
  on public.reservations (property_id, guest_id, signed_at desc)
  where signature_path is not null;

-- --------------------------------------- 2. latest signature on file (guest)

create or replace function public.get_guest_latest_signature(p_guest_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_property_id uuid := public.current_property_id();
  v_row record;
begin
  if v_property_id is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  if not (public.has_permission('fo.actions') or public.has_permission('today')) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if p_guest_id is null then
    return null;
  end if;

  select r.id, r.signature_path, r.signed_at
    into v_row
    from public.reservations r
   where r.property_id = v_property_id
     and r.guest_id = p_guest_id
     and r.signature_path is not null
     and btrim(r.signature_path) <> ''
   order by r.signed_at desc nulls last, r.created_at desc
   limit 1;

  if v_row.id is null then
    return null;
  end if;

  return jsonb_build_object(
    'reservation_id', v_row.id,
    'signature_path', v_row.signature_path,
    'signed_at', v_row.signed_at
  );
end;
$$;

revoke all on function public.get_guest_latest_signature(uuid) from public;
grant execute on function public.get_guest_latest_signature(uuid) to authenticated;

-- ----------------------------------------------------- 3. market segments

create table if not exists public.market_segments (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  code text not null,
  label text not null,
  hint text,
  allow_zero_rate boolean not null default false,
  is_active boolean not null default true,
  is_default boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A database that already carried a draft table still gets the v1.14 columns.
alter table public.market_segments
  add column if not exists hint text,
  add column if not exists allow_zero_rate boolean not null default false,
  add column if not exists is_active boolean not null default true,
  add column if not exists is_default boolean not null default false,
  add column if not exists sort_order integer not null default 0,
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists market_segments_property_code_idx
  on public.market_segments (property_id, code);

create index if not exists market_segments_property_active_idx
  on public.market_segments (property_id, is_active, sort_order);

-- Codes travel to reservations.segment, so they stay uppercase slugs.
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'market_segments_code_check'
       and conrelid = 'public.market_segments'::regclass
  ) then
    alter table public.market_segments
      add constraint market_segments_code_check
      check (code ~ '^[A-Z][A-Z0-9_]{1,31}$');
  end if;
end $$;

drop trigger if exists market_segments_set_updated_at on public.market_segments;
create trigger market_segments_set_updated_at
  before update on public.market_segments
  for each row execute function public.set_updated_at();

-- -------------------------------------------------- seed the seven defaults

-- Every existing property keeps exactly the segments it shipped with: the
-- seven defaults are inserted once, marked active when the property already
-- listed them, and VIP (the app's complimentary segment) starts zero-rate
-- friendly. `on conflict do nothing` keeps custom rows untouched on re-run.
with defaults (code, label, hint, allow_zero_rate, sort_order) as (
  values
    ('WALK_IN', 'Walk-In (Tamu Langsung)', 'Tamu datang langsung ke front desk.', false, 1),
    ('INDIVIDUAL', 'Individual (FIT Direct WA/Telp)', 'FIT yang memesan langsung via WhatsApp / telepon.', false, 2),
    ('CORPORATE', 'Corporate (Perusahaan Swasta)', 'Rate korporat dengan invoice perusahaan.', false, 3),
    ('GOVERNMENT', 'Government (Pemerintah/BUMN)', 'Perjalanan dinas pemerintah, BUMN, atau institusi.', false, 4),
    ('OTA', 'OTA (Online Travel Agent)', 'Booking dari channel online (Traveloka, Agoda, dll).', false, 5),
    ('TRAVEL_AGENT', 'Travel Agent (Biro Wisata)', 'Booking dari biro perjalanan / tour agent.', false, 6),
    ('VIP', 'VIP / Complimentary', 'Tamu VIP, kompliman, atau relasi khusus.', true, 7)
)
insert into public.market_segments (
  property_id, code, label, hint, allow_zero_rate, is_active, is_default, sort_order
)
select p.id,
       d.code,
       d.label,
       d.hint,
       d.allow_zero_rate,
       case
         when jsonb_typeof(p.active_segments) = 'array' then p.active_segments ? d.code
         else true
       end,
       coalesce(p.default_segment = d.code, false),
       d.sort_order
  from public.properties p
  cross join defaults d
on conflict (property_id, code) do nothing;

-- Complimentary / house-use segments are zero-rate by definition.
update public.market_segments
   set allow_zero_rate = true
 where code in ('COMPLIMENTARY', 'HOUSE_USE')
   and allow_zero_rate = false;

-- Exactly one default per property (the first active segment wins when the
-- property never stored one).
update public.market_segments ms
   set is_default = true
 where ms.is_active
   and not exists (
     select 1 from public.market_segments other
      where other.property_id = ms.property_id
        and other.is_default
   )
   and ms.sort_order = (
     select min(candidate.sort_order)
       from public.market_segments candidate
      where candidate.property_id = ms.property_id
        and candidate.is_active
   );

-- --------------------------------------------------- segment delete guard

-- Historical reports read reservations.segment, so a segment still attached to
-- a stay can never disappear. The front desk gets a clear SEGMENT_IN_USE error
-- instead of a broken report.
create or replace function public.protect_market_segment_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.reservations r
     where r.property_id = old.property_id
       and r.segment = old.code
  ) then
    raise exception 'SEGMENT_IN_USE' using errcode = 'P0001';
  end if;

  return old;
end;
$$;

drop trigger if exists market_segments_protect_delete on public.market_segments;
create trigger market_segments_protect_delete
  before delete on public.market_segments
  for each row execute function public.protect_market_segment_delete();

revoke all on function public.protect_market_segment_delete() from public;

-- ------------------------------------------------------- market segment RLS

alter table public.market_segments enable row level security;

drop policy if exists market_segments_select on public.market_segments;
create policy market_segments_select on public.market_segments
  for select to authenticated
  using (property_id = public.current_property_id());

drop policy if exists market_segments_insert on public.market_segments;
create policy market_segments_insert on public.market_segments
  for insert to authenticated
  with check (
    property_id = public.current_property_id()
    and public.has_permission('settings.manage')
  );

drop policy if exists market_segments_update on public.market_segments;
create policy market_segments_update on public.market_segments
  for update to authenticated
  using (
    property_id = public.current_property_id()
    and public.has_permission('settings.manage')
  )
  with check (
    property_id = public.current_property_id()
    and public.has_permission('settings.manage')
  );

drop policy if exists market_segments_delete on public.market_segments;
create policy market_segments_delete on public.market_segments
  for delete to authenticated
  using (
    property_id = public.current_property_id()
    and public.has_permission('settings.manage')
  );

-- ---------------------------------- segment vocabulary is no longer closed

-- v1.4–v1.13 closed the vocabulary with a CHECK listing the seven defaults.
-- Custom segments need the same uppercase slug, nothing more. The constraint is
-- only replaced when every stored value already fits, mirroring 0021/0022.
do $$
declare
  v_invalid text;
begin
  select string_agg(distinct r.segment, ', ')
    into v_invalid
    from public.reservations r
   where r.segment is not null
     and r.segment !~ '^[A-Z][A-Z0-9_]{1,31}$';

  if v_invalid is not null then
    raise notice 'reservations_segment_check skipped — unknown segment values: %', v_invalid;
  else
    alter table public.reservations drop constraint if exists reservations_segment_check;
    alter table public.reservations
      add constraint reservations_segment_check
      check (segment ~ '^[A-Z][A-Z0-9_]{1,31}$');
  end if;
end $$;

do $$
declare
  v_invalid text;
begin
  select string_agg(distinct p.default_segment, ', ')
    into v_invalid
    from public.properties p
   where p.default_segment is not null
     and p.default_segment !~ '^[A-Z][A-Z0-9_]{1,31}$';

  if v_invalid is not null then
    raise notice 'properties_default_segment_check skipped — unknown values: %', v_invalid;
  else
    alter table public.properties drop constraint if exists properties_default_segment_check;
    alter table public.properties
      add constraint properties_default_segment_check
      check (default_segment ~ '^[A-Z][A-Z0-9_]{1,31}$');
  end if;
end $$;

do $$
declare
  v_invalid text;
begin
  select string_agg(distinct rp.default_segment, ', ')
    into v_invalid
    from public.rate_plans rp
   where rp.default_segment is not null
     and rp.default_segment !~ '^[A-Z][A-Z0-9_]{1,31}$';

  if v_invalid is not null then
    raise notice 'rate_plans_default_segment_check skipped — unknown values: %', v_invalid;
  else
    alter table public.rate_plans drop constraint if exists rate_plans_default_segment_check;
    alter table public.rate_plans
      add constraint rate_plans_default_segment_check
      check (
        default_segment is null
        or default_segment ~ '^[A-Z][A-Z0-9_]{1,31}$'
      );
  end if;
end $$;

-- -------------------------------------------------- zero-rate segment check

-- Single source of truth for "may this stay be priced Rp 0?". Used by the
-- booking gate and readable from the client so the modal can show the
-- Complimentary badge before saving.
create or replace function public.segment_allows_zero_rate(p_property_id uuid, p_segment text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select ms.allow_zero_rate
        from public.market_segments ms
       where ms.property_id = p_property_id
         and ms.code = upper(btrim(coalesce(p_segment, '')))
       limit 1
    ),
    false
  );
$$;

revoke all on function public.segment_allows_zero_rate(uuid, text) from public;
grant execute on function public.segment_allows_zero_rate(uuid, text) to authenticated;

-- ------------------------------------------- 5. night audit accepts Rp 0

-- Manual Night Audit (same contract as v1.7.1 / 0011). The room-night insert
-- never divides by a zero night count and never rejects a Rp 0 stay: a
-- complimentary / house-use reservation closes the hotel day like any other.
-- `zero_rate_nights` tells Finance how many nights were closed at Rp 0.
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
         coalesce(r.room_rate, 0),
         round(coalesce(r.room_total, 0) / greatest(r.nights, 1), 2),
         round((coalesce(r.service_charge, 0) + coalesce(r.pb1, 0)) / greatest(r.nights, 1), 2),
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

-- Auto Night Audit (same contract as v1.13.1 / 0021) with the same Rp 0
-- handling: a complimentary stay never blocks the automatic rollover.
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
           coalesce(r.room_rate, 0),
           round(coalesce(r.room_total, 0) / greatest(r.nights, 1), 2),
           round((coalesce(r.service_charge, 0) + coalesce(r.pb1, 0)) / greatest(r.nights, 1), 2),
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

-- ------------------------------------------------ 6. folio void & rebate

alter table public.folio_charges
  add column if not exists is_voided boolean not null default false,
  add column if not exists voided_at timestamptz,
  add column if not exists voided_by uuid,
  add column if not exists void_reason text,
  add column if not exists rebate_of_charge_id uuid
    references public.folio_charges (id) on delete set null,
  add column if not exists is_rebate boolean not null default false;

comment on column public.folio_charges.is_voided is
  'Voided same-day charge. Kept for the audit trail, excluded from folio totals.';
comment on column public.folio_charges.is_rebate is
  'Negative adjustment row that reduces a locked (past business date) charge.';

create index if not exists folio_charges_void_idx
  on public.folio_charges (reservation_id)
  where is_voided;

create index if not exists folio_charges_rebate_idx
  on public.folio_charges (rebate_of_charge_id)
  where rebate_of_charge_id is not null;

-- Void: same-business-date correction. Finance verifies, reason is mandatory,
-- the row stays in the table with strikethrough semantics in the UI.
create or replace function public.void_folio_charge(p_charge_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_property_id uuid := public.current_property_id();
  v_property public.properties;
  v_charge public.folio_charges;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_voided_at timestamptz := now();
begin
  if v_property_id is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  if not (public.has_permission('finance.verify') or public.has_permission('settings.manage')) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if v_reason = '' then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;

  select * into v_property from public.properties where id = v_property_id;

  select * into v_charge
    from public.folio_charges
   where id = p_charge_id
     and property_id = v_property_id
   for update;

  if v_charge.id is null then
    raise exception 'CHARGE_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_charge.is_voided then
    raise exception 'ALREADY_VOIDED' using errcode = 'P0001';
  end if;

  -- A closed business date is immutable: past dates are corrected with a
  -- rebate row, never with a void.
  if coalesce(
       v_charge.business_date,
       (v_charge.created_at at time zone coalesce(v_property.timezone, 'Asia/Jakarta'))::date
     ) <> v_property.current_business_date then
    raise exception 'POSTING_DATE_LOCKED_USE_REBATE' using errcode = 'P0001';
  end if;

  update public.folio_charges
     set is_voided = true,
         voided_at = v_voided_at,
         voided_by = auth.uid(),
         void_reason = v_reason
   where id = v_charge.id;

  return jsonb_build_object(
    'ok', true,
    'charge_id', v_charge.id,
    'reservation_id', v_charge.reservation_id,
    'voided_at', v_voided_at,
    'void_reason', v_reason
  );
end;
$$;

revoke all on function public.void_folio_charge(uuid, text) from public;
grant execute on function public.void_folio_charge(uuid, text) to authenticated;

-- Rebate: negative adjustment against a locked charge, stamped with today's
-- business date so the posting-date lock stays intact. Partial rebates are the
-- normal case (goodwill, late-checkout allowance), so the amount is capped by
-- whatever is still rebatable on the original charge.
create or replace function public.rebate_folio_charge(
  p_charge_id uuid,
  p_amount numeric,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_property_id uuid := public.current_property_id();
  v_property public.properties;
  v_charge public.folio_charges;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_amount numeric(12, 2) := round(coalesce(p_amount, 0), 2);
  v_gross numeric(12, 2);
  v_rebated numeric(12, 2) := 0;
  v_remaining numeric(12, 2);
  v_tax numeric(12, 2) := 0;
  v_net numeric(12, 2);
  v_row public.folio_charges;
begin
  if v_property_id is null then
    raise exception 'AUTH_REQUIRED' using errcode = '42501';
  end if;

  if not (public.has_permission('finance.verify') or public.has_permission('settings.manage')) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if v_reason = '' then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;

  if v_amount <= 0 then
    raise exception 'INVALID_REBATE_AMOUNT' using errcode = 'P0001';
  end if;

  select * into v_property from public.properties where id = v_property_id;

  select * into v_charge
    from public.folio_charges
   where id = p_charge_id
     and property_id = v_property_id
   for update;

  if v_charge.id is null then
    raise exception 'CHARGE_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_charge.is_voided then
    raise exception 'CHARGE_VOIDED' using errcode = 'P0001';
  end if;

  if v_charge.is_rebate then
    raise exception 'REBATE_NOT_REBATABLE' using errcode = 'P0001';
  end if;

  v_gross := round(v_charge.amount + coalesce(v_charge.tax_amount, 0), 2);
  if v_gross <= 0 then
    raise exception 'NOTHING_TO_REBATE' using errcode = 'P0001';
  end if;

  select coalesce(sum(-1 * (r.amount + coalesce(r.tax_amount, 0))), 0)
    into v_rebated
    from public.folio_charges r
   where r.rebate_of_charge_id = v_charge.id
     and r.is_rebate
     and not r.is_voided;

  v_remaining := round(v_gross - v_rebated, 2);
  if v_remaining <= 0 then
    raise exception 'ALREADY_FULLY_REBATED' using errcode = 'P0001';
  end if;

  if v_amount > v_remaining then
    raise exception 'REBATE_EXCEEDS_REMAINING' using errcode = 'P0001';
  end if;

  -- Keep the tax proportional so the rebate reduces the folio by exactly the
  -- requested nominal (service + PB1 included).
  v_tax := case
             when coalesce(v_charge.tax_amount, 0) <> 0
               then round(-1 * (v_amount * v_charge.tax_amount) / v_gross, 2)
             else 0
           end;
  v_net := round(-1 * v_amount - v_tax, 2);

  insert into public.folio_charges (
    property_id, reservation_id, category, description, quantity, unit_price,
    amount, tax_amount, folio_window, business_date, is_room_night_charge,
    posted_by, is_rebate, rebate_of_charge_id
  ) values (
    v_charge.property_id,
    v_charge.reservation_id,
    v_charge.category,
    left(format('Rebate: %s — %s', v_charge.description, v_reason), 240),
    1,
    v_net,
    v_net,
    v_tax,
    v_charge.folio_window,
    v_property.current_business_date,
    false,
    auth.uid(),
    true,
    v_charge.id
  ) returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'charge_id', v_row.id,
    'rebate_of_charge_id', v_charge.id,
    'reservation_id', v_row.reservation_id,
    'amount', v_row.amount,
    'tax_amount', v_row.tax_amount,
    'business_date', v_row.business_date,
    'remaining_rebatable_amount', round(v_remaining - v_amount, 2)
  );
end;
$$;

revoke all on function public.rebate_folio_charge(uuid, numeric, text) from public;
grant execute on function public.rebate_folio_charge(uuid, numeric, text) to authenticated;

-- The folio charge UPDATE policy must accept a void by finance, not only a
-- folio-window move (v1.1 shipped select/insert/delete plus the move path).
drop policy if exists folio_charges_update on public.folio_charges;
create policy folio_charges_update on public.folio_charges
  for update to authenticated
  using (
    property_id = public.current_property_id()
    and (
      public.has_permission('fo.actions')
      or public.has_permission('finance')
      or public.has_permission('finance.verify')
      or public.has_permission('settings.manage')
    )
  )
  with check (
    property_id = public.current_property_id()
    and (
      public.has_permission('fo.actions')
      or public.has_permission('finance')
      or public.has_permission('finance.verify')
      or public.has_permission('settings.manage')
    )
  );

notify pgrst, 'reload schema';
