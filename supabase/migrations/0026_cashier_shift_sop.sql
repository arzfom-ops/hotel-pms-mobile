-- Release v1.15.0 — Hospitality-standard Front Office Cashier & Shift SOP.
-- Apply after 0025 when upgrading an existing database.
--
--   1. public.shift_cash_drops — mid-shift cash drops (Setor Brankas) recorded
--      inside an open shift, with envelope number and witness name so the sealed
--      envelope handed to Finance can be traced back to the cashier.
--   2. public.payments.method accepts CITY_LEDGER (company / corporate / OTA AR)
--      next to CASH, TRANSFER, QRIS and EDC; is_refund marks money paid back to
--      the guest, and shift_id is guaranteed so every payment / refund is
--      attributable to a cashier shift.
--   3. public.shifts carries the close-shift audit columns: retained cash float,
--      remittance amount, mid-shift drop total, variance + written note, and the
--      mandatory 5-point closing checklist.
--   4. run_night_audit() and run_auto_night_audit_for_property(uuid) keep every
--      existing cashier_summary key and add CITY_LEDGER plus REFUND (gross refunds
--      of the business date), so historical Manager Flash Reports keep reading
--      the same fields while Finance sees the new settlement channels.
--
-- Every statement is idempotent so the migration can be re-run safely.

-- ----------------------------------------------- 1. mid-shift cash drops

create table if not exists public.shift_cash_drops (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  shift_id uuid not null references public.shifts (id) on delete cascade,
  amount numeric(14, 2) not null check (amount > 0),
  envelope_number text,
  notes text,
  dropped_by uuid,
  witness_name text,
  created_at timestamptz not null default now()
);

-- A draft table from an older build still gets the v1.15 shape.
alter table public.shift_cash_drops
  add column if not exists property_id uuid,
  add column if not exists shift_id uuid,
  add column if not exists amount numeric(14, 2),
  add column if not exists envelope_number text,
  add column if not exists notes text,
  add column if not exists dropped_by uuid,
  add column if not exists witness_name text,
  add column if not exists created_at timestamptz not null default now();

create index if not exists shift_cash_drops_shift_idx
  on public.shift_cash_drops (shift_id, created_at);

create index if not exists shift_cash_drops_property_idx
  on public.shift_cash_drops (property_id, created_at desc);

comment on table public.shift_cash_drops is
  'Mid-shift cash drop (Setor Brankas) recorded by the cashier inside an open shift.';
comment on column public.shift_cash_drops.envelope_number is
  'Number printed on the sealed remittance envelope handed to Finance.';
comment on column public.shift_cash_drops.witness_name is
  'Supervisor / second cashier who witnessed the drop being sealed.';

alter table public.shift_cash_drops enable row level security;

drop policy if exists shift_cash_drops_select on public.shift_cash_drops;
create policy shift_cash_drops_select on public.shift_cash_drops
  for select to authenticated
  using (property_id = public.current_property_id());

drop policy if exists shift_cash_drops_insert on public.shift_cash_drops;
create policy shift_cash_drops_insert on public.shift_cash_drops
  for insert to authenticated
  with check (
    property_id = public.current_property_id()
    and (
      public.has_permission('fo.actions')
      or public.has_permission('finance')
      or public.has_permission('settings.manage')
    )
  );

drop policy if exists shift_cash_drops_update on public.shift_cash_drops;
create policy shift_cash_drops_update on public.shift_cash_drops
  for update to authenticated
  using (
    property_id = public.current_property_id()
    and (
      public.has_permission('fo.actions')
      or public.has_permission('finance')
      or public.has_permission('settings.manage')
    )
  )
  with check (
    property_id = public.current_property_id()
    and (
      public.has_permission('fo.actions')
      or public.has_permission('finance')
      or public.has_permission('settings.manage')
    )
  );

drop policy if exists shift_cash_drops_delete on public.shift_cash_drops;
create policy shift_cash_drops_delete on public.shift_cash_drops
  for delete to authenticated
  using (
    property_id = public.current_property_id()
    and (
      public.has_permission('finance')
      or public.has_permission('settings.manage')
    )
  );

-- --------------------------- 2. CITY_LEDGER, refunds and shift attribution

-- v1.0–v1.14 stored `payments.method` as the public.payment_method enum. The
-- vocabulary must grow (CITY_LEDGER) without an enum migration on a live
-- database, so the column becomes text guarded by a check constraint - the same
-- pattern 0022 used for reservations.source. Legacy rows stay 100% valid.
do $$
declare
  v_udt text;
begin
  select c.udt_name
    into v_udt
    from information_schema.columns c
   where c.table_schema = 'public'
     and c.table_name = 'payments'
     and c.column_name = 'method';

  if v_udt = 'payment_method' then
    alter table public.payments alter column method drop default;
    alter table public.payments alter column method type text using method::text;
    alter table public.payments alter column method set not null;
  end if;
end $$;

-- Keep the enum usable for any partner integration that still casts to it.
do $$
begin
  if exists (select 1 from pg_type where typname = 'payment_method') then
    alter type public.payment_method add value if not exists 'CITY_LEDGER';
  end if;
exception when others then
  raise notice 'payment_method enum left untouched: %', sqlerrm;
end $$;

alter table public.payments
  add column if not exists is_refund boolean not null default false,
  add column if not exists shift_id uuid;

update public.payments set is_refund = false where is_refund is null;

-- shift_id already exists since 0001 on most databases; the FK is only added
-- when it is really missing.
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'payments_shift_id_fkey'
       and conrelid = 'public.payments'::regclass
  ) then
    alter table public.payments
      add constraint payments_shift_id_fkey
      foreign key (shift_id) references public.shifts (id) on delete set null;
  end if;
end $$;

create index if not exists payments_shift_refund_idx
  on public.payments (shift_id, is_refund);

comment on column public.payments.is_refund is
  'Money paid back to the guest (deposit return / overpayment). Never an inflow.';
comment on column public.payments.shift_id is
  'Cashier shift that took (or refunded) this payment, so the drawer reconciles per shift.';

-- The constraint is installed only when every stored value already fits.
do $$
declare
  v_unknown text;
begin
  select string_agg(distinct method, ', ')
    into v_unknown
    from public.payments
   where method not in (
     'CASH', 'TRANSFER', 'QRIS', 'EDC', 'CITY_LEDGER',
     'OTA_COLLECT', 'DEPOSIT', 'DEPOSIT_REFUND'
   );

  if v_unknown is not null then
    raise notice 'payments_method_check skipped — unknown method values: %', v_unknown;
    return;
  end if;

  alter table public.payments drop constraint if exists payments_method_check;
  alter table public.payments
    add constraint payments_method_check
    check (
      method in (
        'CASH',          -- Tunai
        'TRANSFER',      -- Transfer bank
        'QRIS',          -- QRIS
        'EDC',           -- Kartu EDC / debit / kredit
        'CITY_LEDGER',   -- Company / corporate / OTA AR, ditagih Finance
        'OTA_COLLECT',   -- Dibayar channel OTA, menjadi piutang
        'DEPOSIT',       -- Deposit jaminan (liabilitas)
        'DEPOSIT_REFUND' -- Pengembalian deposit (legacy, is_refund = true)
      )
    );
end $$;

-- ------------------------------------------- 3. shift close audit columns

alter table public.shifts
  add column if not exists cash_float_retained numeric(14, 2) not null default 0,
  add column if not exists remittance_amount numeric(14, 2) not null default 0,
  add column if not exists cash_drop_total numeric(14, 2) not null default 0,
  add column if not exists variance_amount numeric(14, 2) not null default 0,
  add column if not exists variance_note text,
  add column if not exists closing_checklist jsonb;

comment on column public.shifts.cash_float_retained is
  'Petty cash kept in the drawer for the next shift (Modal Awal).';
comment on column public.shifts.remittance_amount is
  'Cash put into the sealed envelope and handed to Finance (Uang Setoran).';
comment on column public.shifts.cash_drop_total is
  'Sum of every mid-shift cash drop recorded during this shift.';
comment on column public.shifts.variance_amount is
  'Over (+)/short (-) of the counted drawer against the system expectation.';
comment on column public.shifts.variance_note is
  'Mandatory written reason whenever variance_amount <> 0.';
comment on column public.shifts.closing_checklist is
  '5-point SOP closing checklist: {"items": {...}, "all_checked": true}.';

-- Historical closed shifts get a usable remittance / variance value for the
-- per-shift Cashier Summary without touching the verification workflow.
update public.shifts
   set remittance_amount = coalesce(cash_drop, 0),
       cash_float_retained = coalesce(cash_float, opening_cash, 0),
       variance_amount = coalesce(variance, 0)
 where closed_at is not null
   and remittance_amount = 0
   and cash_drop_total = 0;

-- ------------------------------ 4. night audit cashier summary (v1.15.0)

-- Manual Night Audit: identical to v1.14.3 except that cashier_summary now
-- carries CITY_LEDGER and REFUND next to the four drawer channels, so the
-- Manager Flash Report shows every settlement channel of the business date.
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
    'CASH', coalesce(sum(case when method = 'CASH' and not is_refund then amount else 0 end), 0),
    'QRIS', coalesce(sum(case when method = 'QRIS' and not is_refund then amount else 0 end), 0),
    'TRANSFER', coalesce(sum(case when method = 'TRANSFER' and not is_refund then amount else 0 end), 0),
    'EDC', coalesce(sum(case when method = 'EDC' and not is_refund then amount else 0 end), 0),
    'CITY_LEDGER', coalesce(sum(case when method = 'CITY_LEDGER' and not is_refund then amount else 0 end), 0),
    'REFUND', coalesce(sum(case when is_refund then amount else 0 end), 0)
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

-- --------------------- auto night audit (same v1.15.0 cashier summary)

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
      'CASH', coalesce(sum(case when method = 'CASH' and not is_refund then amount else 0 end), 0),
      'QRIS', coalesce(sum(case when method = 'QRIS' and not is_refund then amount else 0 end), 0),
      'TRANSFER', coalesce(sum(case when method = 'TRANSFER' and not is_refund then amount else 0 end), 0),
      'EDC', coalesce(sum(case when method = 'EDC' and not is_refund then amount else 0 end), 0),
      'CITY_LEDGER', coalesce(sum(case when method = 'CITY_LEDGER' and not is_refund then amount else 0 end), 0),
      'REFUND', coalesce(sum(case when is_refund then amount else 0 end), 0)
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

revoke all on function public.run_night_audit() from public;
grant execute on function public.run_night_audit() to authenticated;

revoke all on function public.run_auto_night_audit_for_property(uuid) from public, anon, authenticated;
grant execute on function public.run_auto_night_audit_for_property(uuid) to service_role;

notify pgrst, 'reload schema';
