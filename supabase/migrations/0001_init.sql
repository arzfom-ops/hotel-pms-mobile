-- Hotel PMS — multi-tenant schema, RLS, onboarding and channel-manager RPCs.
-- Apply with `supabase db push` or paste into the Supabase SQL editor.

create extension if not exists pgcrypto;

create type public.room_status as enum ('CLEAN', 'OCCUPIED', 'DIRTY', 'CLEANING', 'OUT_OF_ORDER');
create type public.reservation_status as enum ('CONFIRMED', 'IN_HOUSE', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW');
create type public.booking_source as enum ('WALK_IN', 'DIRECT_WA', 'OTA');
create type public.payment_method as enum ('CASH', 'TRANSFER', 'QRIS', 'OTA_COLLECT', 'DEPOSIT', 'DEPOSIT_REFUND');
create type public.shift_status as enum ('OPEN', 'PENDING_VERIFICATION', 'VERIFIED');
create type public.receivable_status as enum ('UNSETTLED', 'SETTLED');
create type public.charge_category as enum ('ROOM', 'EXTRA_BED', 'EARLY_CHECKOUT', 'LATE_CHECKOUT', 'FNB', 'MINIBAR', 'LAUNDRY', 'OTHER');
create type public.tax_mode as enum ('INCLUSIVE', 'EXCLUSIVE');

create table public.properties (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  legal_name text,
  address text,
  phone text,
  email text,
  timezone text not null default 'Asia/Jakarta',
  currency text not null default 'IDR',
  pb1_rate numeric(5, 2) not null default 10 check (pb1_rate >= 0 and pb1_rate <= 100),
  service_charge_enabled boolean not null default true,
  service_charge_rate numeric(5, 2) not null default 5 check (service_charge_rate >= 0 and service_charge_rate <= 100),
  tax_mode public.tax_mode not null default 'EXCLUSIVE',
  cm_api_key text not null unique default encode(gen_random_bytes(24), 'hex'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  name text not null,
  description text,
  is_system_owner boolean not null default false,
  permissions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (property_id, name)
);

create unique index roles_single_owner_idx on public.roles (property_id) where is_system_owner;

-- The owner role can never be deleted, demoted or stripped of permissions:
-- locking an owner out of their own property has no in-app recovery path.
create or replace function public.protect_system_owner_role()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    if old.is_system_owner then
      raise exception 'SYSTEM_OWNER_ROLE_PROTECTED' using errcode = '42501';
    end if;
    return old;
  end if;

  if old.is_system_owner then
    if new.is_system_owner is not true
       or new.property_id <> old.property_id
       or new.permissions is distinct from old.permissions then
      raise exception 'SYSTEM_OWNER_ROLE_PROTECTED' using errcode = '42501';
    end if;
  elsif new.is_system_owner then
    raise exception 'SYSTEM_OWNER_ROLE_PROTECTED' using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger roles_protect_system_owner
  before update or delete on public.roles
  for each row execute function public.protect_system_owner_role();

create table public.staff (
  id uuid primary key references auth.users (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  role_id uuid not null references public.roles (id) on delete restrict,
  full_name text not null,
  email text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.room_types (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  name text not null,
  code text not null,
  capacity integer not null default 2 check (capacity > 0),
  base_rate numeric(12, 2) not null default 0 check (base_rate >= 0),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (property_id, code)
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  room_number text not null,
  floor integer not null default 1,
  room_type_id uuid not null references public.room_types (id) on delete restrict,
  status public.room_status not null default 'CLEAN',
  notes text,
  ooo_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (property_id, room_number)
);

create table public.rate_plans (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  room_type_id uuid references public.room_types (id) on delete cascade,
  name text not null,
  code text not null,
  modifier_type text not null default 'PERCENT' check (modifier_type in ('PERCENT', 'AMOUNT')),
  modifier_value numeric(12, 2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (property_id, code)
);

create table public.guests (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  full_name text not null,
  phone text,
  email text,
  id_number text,
  address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  code text not null,
  guest_id uuid not null references public.guests (id) on delete restrict,
  room_id uuid references public.rooms (id) on delete set null,
  room_type_id uuid not null references public.room_types (id) on delete restrict,
  rate_plan_id uuid references public.rate_plans (id) on delete set null,
  check_in date not null,
  check_out date not null,
  nights integer not null check (nights > 0),
  adults integer not null default 1 check (adults > 0),
  children integer not null default 0 check (children >= 0),
  source public.booking_source not null default 'WALK_IN',
  ota_name text,
  status public.reservation_status not null default 'CONFIRMED',
  room_rate numeric(12, 2) not null default 0,
  room_total numeric(12, 2) not null default 0,
  service_charge numeric(12, 2) not null default 0,
  pb1 numeric(12, 2) not null default 0,
  total_amount numeric(12, 2) not null default 0,
  deposit_amount numeric(12, 2) not null default 0,
  notes text,
  external_ref text,
  checked_in_at timestamptz,
  checked_out_at timestamptz,
  created_by uuid references public.staff (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reservations_dates_valid check (check_out > check_in),
  unique (property_id, code)
);

create index reservations_property_dates_idx on public.reservations (property_id, check_in, check_out);
create index reservations_room_idx on public.reservations (room_id);

create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  opened_by uuid references public.staff (id) on delete set null,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  opening_cash numeric(12, 2) not null default 0,
  expected_cash numeric(12, 2),
  actual_cash numeric(12, 2),
  variance numeric(12, 2),
  status public.shift_status not null default 'OPEN',
  closing_notes text,
  verified_by uuid references public.staff (id) on delete set null,
  verified_at timestamptz,
  audit_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index shifts_single_open_idx on public.shifts (property_id) where status = 'OPEN';

create table public.folio_charges (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  reservation_id uuid not null references public.reservations (id) on delete cascade,
  category public.charge_category not null default 'OTHER',
  description text not null,
  quantity numeric(10, 2) not null default 1 check (quantity > 0),
  unit_price numeric(12, 2) not null default 0,
  amount numeric(12, 2) not null default 0,
  tax_amount numeric(12, 2) not null default 0,
  posted_by uuid references public.staff (id) on delete set null,
  created_at timestamptz not null default now()
);

create index folio_charges_reservation_idx on public.folio_charges (reservation_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  reservation_id uuid references public.reservations (id) on delete cascade,
  shift_id uuid references public.shifts (id) on delete set null,
  method public.payment_method not null,
  amount numeric(12, 2) not null check (amount > 0),
  reference text,
  notes text,
  received_by uuid references public.staff (id) on delete set null,
  created_at timestamptz not null default now()
);

create index payments_reservation_idx on public.payments (reservation_id);
create index payments_shift_idx on public.payments (shift_id);

create table public.ota_receivables (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  reservation_id uuid not null references public.reservations (id) on delete cascade,
  ota_name text not null,
  amount numeric(12, 2) not null check (amount > 0),
  status public.receivable_status not null default 'UNSETTLED',
  bank_reference text,
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (reservation_id)
);

create table public.housekeeping_logs (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  room_id uuid not null references public.rooms (id) on delete cascade,
  staff_id uuid references public.staff (id) on delete set null,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  duration_minutes integer,
  notes text,
  created_at timestamptz not null default now()
);

create index housekeeping_logs_room_idx on public.housekeeping_logs (room_id, started_at desc);

create table public.daily_ari (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  room_type_id uuid not null references public.room_types (id) on delete cascade,
  date date not null,
  available_count integer not null default 0 check (available_count >= 0),
  rate numeric(12, 2) not null default 0 check (rate >= 0),
  closed boolean not null default false,
  min_stay integer not null default 1 check (min_stay >= 1),
  updated_at timestamptz not null default now(),
  unique (property_id, room_type_id, date)
);

create table public.channel_webhook_logs (
  id uuid primary key default gen_random_uuid(),
  property_id uuid references public.properties (id) on delete cascade,
  event_type text,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'RECEIVED',
  error text,
  reservation_id uuid references public.reservations (id) on delete set null,
  received_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- helpers

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'properties', 'roles', 'staff', 'room_types', 'rooms', 'rate_plans',
    'guests', 'reservations', 'shifts', 'daily_ari'
  ]
  loop
    execute format(
      'create trigger %1$s_set_updated_at before update on public.%1$s
       for each row execute function public.set_updated_at()', t
    );
  end loop;
end;
$$;

create or replace function public.current_property_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select property_id from public.staff where id = auth.uid() and is_active limit 1;
$$;

create or replace function public.has_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(bool_or(r.is_system_owner or (r.permissions ? p_permission)), false)
  from public.staff s
  join public.roles r on r.id = s.role_id
  where s.id = auth.uid() and s.is_active;
$$;

-- ------------------------------------------------------------- onboarding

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
    "fo.actions","hk.actions","finance.verify","settings.manage","reports.export"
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

  insert into public.roles (property_id, name, description, is_system_owner, permissions)
  values (v_property_id, 'Owner',
          'Full access to every module. System role, cannot be deleted.',
          true, v_owner_permissions)
  returning id into v_owner_role_id;

  insert into public.roles (property_id, name, description, permissions) values
    (v_property_id, 'Front Office',
     'Arrivals, departures, walk-in bookings and folio cashiering.',
     '["today","rooms","finance","reports","fo.actions","reports.export"]'::jsonb),
    (v_property_id, 'Housekeeping',
     'Room cleaning, OOO reporting and housekeeping history.',
     '["today","rooms","hk.actions"]'::jsonb),
    (v_property_id, 'Finance',
     'Shift handover verification, OTA receivables and financial reports.',
     '["finance","reports","finance.verify","reports.export"]'::jsonb);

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

-- --------------------------------------------------- channel manager API

-- API keys are the only credential. p_property_id is retained for signature
-- compatibility but never grants access on its own.
create or replace function public.cm_resolve_property(p_key text, p_property_id uuid default null)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.properties where cm_api_key = p_key limit 1;
$$;

create or replace function public.cm_ari(
  p_key text,
  p_from date,
  p_to date,
  p_property_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_property_id uuid := public.cm_resolve_property(p_key, p_property_id);
  v_rows jsonb;
begin
  if v_property_id is null then
    raise exception 'INVALID_API_KEY';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'INVALID_DATE_RANGE';
  end if;

  select coalesce(jsonb_agg(row_to_json(r)::jsonb order by r.stay_date, r.room_type_code), '[]'::jsonb)
    into v_rows
    from (
      select d.date as stay_date,
             rt.code as room_type_code,
             rt.name as room_type_name,
             d.available_count as rooms_available,
             d.rate,
             d.closed,
             d.min_stay
        from public.daily_ari d
        join public.room_types rt on rt.id = d.room_type_id
       where d.property_id = v_property_id
         and d.date between p_from and p_to
    ) r;

  return jsonb_build_object(
    'property_id', v_property_id,
    'from', p_from,
    'to', p_to,
    'days', v_rows
  );
end;
$$;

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

    -- Channel retries must not duplicate the stay.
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

    v_ota_name := coalesce(nullif(p_payload ->> 'ota_name', ''), 'OTA');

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
      adults, children, source, ota_name, status,
      room_rate, room_total, service_charge, pb1, total_amount,
      notes, external_ref
    ) values (
      v_property_id, v_code, v_guest_id, v_room_id, v_room_type.id,
      v_check_in, v_check_out, v_nights,
      greatest(coalesce((p_payload ->> 'adults')::integer, 1), 1),
      greatest(coalesce((p_payload ->> 'children')::integer, 0), 0),
      'OTA', v_ota_name, 'CONFIRMED',
      v_rate, v_room_total, v_service, v_pb1, v_total,
      nullif(p_payload ->> 'notes', ''), nullif(p_payload ->> 'external_id', '')
    ) returning id into v_reservation_id;

    insert into public.folio_charges (property_id, reservation_id, category, description, quantity, unit_price, amount, tax_amount)
    values (v_property_id, v_reservation_id, 'ROOM',
            format('Room charge %s night(s) @ %s', v_nights, v_rate),
            v_nights, v_rate, v_room_total, v_service + v_pb1);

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

revoke all on function public.cm_ari(text, date, date, uuid) from public;
revoke all on function public.cm_ingest_booking(text, jsonb, uuid) from public;
grant execute on function public.cm_ari(text, date, date, uuid) to anon, authenticated;
grant execute on function public.cm_ingest_booking(text, jsonb, uuid) to anon, authenticated;

-- ------------------------------------------------------------------- RLS

alter table public.properties enable row level security;
alter table public.roles enable row level security;
alter table public.staff enable row level security;
alter table public.room_types enable row level security;
alter table public.rooms enable row level security;
alter table public.rate_plans enable row level security;
alter table public.guests enable row level security;
alter table public.reservations enable row level security;
alter table public.shifts enable row level security;
alter table public.folio_charges enable row level security;
alter table public.payments enable row level security;
alter table public.ota_receivables enable row level security;
alter table public.housekeeping_logs enable row level security;
alter table public.daily_ari enable row level security;
alter table public.channel_webhook_logs enable row level security;

create policy properties_select on public.properties
  for select to authenticated using (id = public.current_property_id());
create policy properties_update on public.properties
  for update to authenticated
  using (id = public.current_property_id() and public.has_permission('settings.manage'))
  with check (id = public.current_property_id() and public.has_permission('settings.manage'));

create policy roles_select on public.roles
  for select to authenticated using (property_id = public.current_property_id());
create policy roles_insert on public.roles
  for insert to authenticated
  with check (property_id = public.current_property_id() and public.has_permission('settings.manage'));
create policy roles_update on public.roles
  for update to authenticated
  using (property_id = public.current_property_id() and not is_system_owner and public.has_permission('settings.manage'))
  with check (property_id = public.current_property_id() and not is_system_owner and public.has_permission('settings.manage'));
create policy roles_delete on public.roles
  for delete to authenticated
  using (property_id = public.current_property_id() and not is_system_owner and public.has_permission('settings.manage'));

create policy staff_select on public.staff
  for select to authenticated using (property_id = public.current_property_id());
create policy staff_insert on public.staff
  for insert to authenticated
  with check (property_id = public.current_property_id() and public.has_permission('settings.manage'));
create policy staff_update on public.staff
  for update to authenticated
  using (property_id = public.current_property_id() and public.has_permission('settings.manage'))
  with check (property_id = public.current_property_id() and public.has_permission('settings.manage'));

create policy room_types_select on public.room_types
  for select to authenticated using (property_id = public.current_property_id());
create policy room_types_write on public.room_types
  for all to authenticated
  using (property_id = public.current_property_id() and public.has_permission('settings.manage'))
  with check (property_id = public.current_property_id() and public.has_permission('settings.manage'));

create policy rooms_select on public.rooms
  for select to authenticated using (property_id = public.current_property_id());
create policy rooms_update on public.rooms
  for update to authenticated
  using (property_id = public.current_property_id() and public.has_permission('rooms'))
  with check (property_id = public.current_property_id() and public.has_permission('rooms'));
create policy rooms_insert on public.rooms
  for insert to authenticated
  with check (property_id = public.current_property_id() and public.has_permission('settings.manage'));
create policy rooms_delete on public.rooms
  for delete to authenticated
  using (property_id = public.current_property_id() and public.has_permission('settings.manage'));

create policy rate_plans_select on public.rate_plans
  for select to authenticated using (property_id = public.current_property_id());
create policy rate_plans_write on public.rate_plans
  for all to authenticated
  using (property_id = public.current_property_id() and public.has_permission('settings.manage'))
  with check (property_id = public.current_property_id() and public.has_permission('settings.manage'));

create policy guests_select on public.guests
  for select to authenticated using (property_id = public.current_property_id());
create policy guests_insert on public.guests
  for insert to authenticated
  with check (property_id = public.current_property_id() and (public.has_permission('today') or public.has_permission('rooms')));
create policy guests_update on public.guests
  for update to authenticated
  using (property_id = public.current_property_id() and public.has_permission('today'))
  with check (property_id = public.current_property_id() and public.has_permission('today'));

create policy reservations_select on public.reservations
  for select to authenticated using (property_id = public.current_property_id());
create policy reservations_insert on public.reservations
  for insert to authenticated
  with check (property_id = public.current_property_id() and (public.has_permission('today') or public.has_permission('rooms')));
create policy reservations_update on public.reservations
  for update to authenticated
  using (property_id = public.current_property_id() and public.has_permission('today'))
  with check (property_id = public.current_property_id() and public.has_permission('today'));
create policy reservations_delete on public.reservations
  for delete to authenticated
  using (property_id = public.current_property_id() and public.has_permission('settings.manage'));

create policy folio_charges_select on public.folio_charges
  for select to authenticated using (property_id = public.current_property_id());
create policy folio_charges_insert on public.folio_charges
  for insert to authenticated
  with check (property_id = public.current_property_id() and (public.has_permission('today') or public.has_permission('finance')));
create policy folio_charges_delete on public.folio_charges
  for delete to authenticated
  using (property_id = public.current_property_id() and public.has_permission('settings.manage'));

create policy payments_select on public.payments
  for select to authenticated using (property_id = public.current_property_id());
create policy payments_insert on public.payments
  for insert to authenticated
  with check (property_id = public.current_property_id() and (public.has_permission('today') or public.has_permission('finance')));
create policy payments_delete on public.payments
  for delete to authenticated
  using (property_id = public.current_property_id() and public.has_permission('settings.manage'));

create policy shifts_select on public.shifts
  for select to authenticated using (property_id = public.current_property_id());
create policy shifts_insert on public.shifts
  for insert to authenticated
  with check (property_id = public.current_property_id() and public.has_permission('finance'));
create policy shifts_update on public.shifts
  for update to authenticated
  using (property_id = public.current_property_id() and public.has_permission('finance'))
  with check (property_id = public.current_property_id() and public.has_permission('finance'));

create policy ota_receivables_select on public.ota_receivables
  for select to authenticated using (property_id = public.current_property_id());
create policy ota_receivables_insert on public.ota_receivables
  for insert to authenticated
  with check (property_id = public.current_property_id() and (public.has_permission('today') or public.has_permission('finance')));
create policy ota_receivables_update on public.ota_receivables
  for update to authenticated
  using (property_id = public.current_property_id() and (public.has_permission('finance.verify') or public.has_permission('finance')))
  with check (property_id = public.current_property_id() and (public.has_permission('finance.verify') or public.has_permission('finance')));

create policy housekeeping_logs_select on public.housekeeping_logs
  for select to authenticated using (property_id = public.current_property_id());
create policy housekeeping_logs_insert on public.housekeeping_logs
  for insert to authenticated
  with check (property_id = public.current_property_id() and public.has_permission('rooms'));
create policy housekeeping_logs_update on public.housekeeping_logs
  for update to authenticated
  using (property_id = public.current_property_id() and public.has_permission('rooms'))
  with check (property_id = public.current_property_id() and public.has_permission('rooms'));

create policy daily_ari_select on public.daily_ari
  for select to authenticated using (property_id = public.current_property_id());
create policy daily_ari_write on public.daily_ari
  for all to authenticated
  using (property_id = public.current_property_id() and public.has_permission('settings.manage'))
  with check (property_id = public.current_property_id() and public.has_permission('settings.manage'));

create policy channel_webhook_logs_select on public.channel_webhook_logs
  for select to authenticated
  using (property_id = public.current_property_id() and (public.has_permission('finance') or public.has_permission('settings')));
