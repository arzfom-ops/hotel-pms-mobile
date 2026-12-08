-- Release v1.7 — Room Move, State-Aware Edit Reservation and Rate Override log.
-- Apply after 0009 when upgrading an existing database.
--
-- Both tables are append-only audit trails:
--   * room_moves               one row per physical room move (anti-conflict
--                              target room, old room HK/OOO status, rate action)
--   * reservation_change_logs  one row per edit / rate override with a JSONB diff
--
-- They never touch folio_charges. Night Audit stays the only writer of posted
-- room-night revenue, and enforce_posting_date_lock keeps closed days locked.

-- ------------------------------------------------------------- room moves

create table if not exists public.room_moves (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  reservation_id uuid not null references public.reservations (id) on delete cascade,
  from_room_id uuid references public.rooms (id) on delete set null,
  to_room_id uuid not null references public.rooms (id) on delete restrict,
  from_room_type_id uuid references public.room_types (id) on delete set null,
  to_room_type_id uuid references public.room_types (id) on delete set null,
  old_room_status text not null default 'DIRTY',
  rate_action text not null default 'KEEP_OLD',
  old_rate numeric(12, 2) not null default 0,
  new_rate numeric(12, 2) not null default 0,
  reason text,
  business_date date not null,
  moved_by uuid references public.staff (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint room_moves_old_room_status_check
    check (old_room_status in ('CLEAN', 'DIRTY', 'OUT_OF_ORDER')),
  constraint room_moves_rate_action_check
    check (rate_action in ('KEEP_OLD', 'USE_NEW', 'CUSTOM'))
);

create index if not exists room_moves_reservation_idx
  on public.room_moves (reservation_id, created_at desc);
create index if not exists room_moves_property_idx
  on public.room_moves (property_id, created_at desc);

alter table public.room_moves enable row level security;

drop policy if exists room_moves_select on public.room_moves;
create policy room_moves_select on public.room_moves
  for select to authenticated
  using (property_id = public.current_property_id());

drop policy if exists room_moves_insert on public.room_moves;
create policy room_moves_insert on public.room_moves
  for insert to authenticated
  with check (
    property_id = public.current_property_id()
    and public.has_permission('fo.actions')
  );

grant select, insert on public.room_moves
  to postgres, anon, authenticated, service_role;

-- ------------------------------------------------- reservation change logs

create table if not exists public.reservation_change_logs (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  reservation_id uuid not null references public.reservations (id) on delete cascade,
  action_type text not null default 'EDIT_RESERVATION',
  changes jsonb not null default '{}'::jsonb,
  reason text,
  business_date date not null,
  changed_by uuid references public.staff (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint reservation_change_logs_action_type_check
    check (action_type in ('EDIT_RESERVATION', 'RATE_OVERRIDE', 'ROOM_MOVE', 'GUEST_UPDATE'))
);

create index if not exists reservation_change_logs_reservation_idx
  on public.reservation_change_logs (reservation_id, created_at desc);
create index if not exists reservation_change_logs_property_idx
  on public.reservation_change_logs (property_id, created_at desc);

alter table public.reservation_change_logs enable row level security;

drop policy if exists reservation_change_logs_select on public.reservation_change_logs;
create policy reservation_change_logs_select on public.reservation_change_logs
  for select to authenticated
  using (property_id = public.current_property_id());

drop policy if exists reservation_change_logs_insert on public.reservation_change_logs;
create policy reservation_change_logs_insert on public.reservation_change_logs
  for insert to authenticated
  with check (
    property_id = public.current_property_id()
    and public.has_permission('fo.actions')
  );

grant select, insert on public.reservation_change_logs
  to postgres, anon, authenticated, service_role;

-- ------------------------------------------------------- atomic room move

-- One transaction: reservation financials, both room statuses, room_moves and
-- reservation_change_logs. Already-posted folio_charges are never touched.
-- SECURITY DEFINER so the multi-table write is atomic; property scoping and
-- fo.actions are re-checked explicitly because RLS is bypassed here.
create or replace function public.move_room(
  p_reservation_id uuid,
  p_to_room_id uuid,
  p_old_room_status text,
  p_rate_action text,
  p_custom_rate numeric default null,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_property_id uuid := public.current_property_id();
  v_prop public.properties;
  v_res public.reservations;
  v_room public.rooms;
  v_old_room public.rooms;
  v_old_rate numeric(12, 2);
  v_new_rate numeric(12, 2);
  v_gross numeric(12, 2);
  v_base numeric(12, 2);
  v_room_total numeric(12, 2);
  v_service numeric(12, 2);
  v_pb1 numeric(12, 2);
  v_total numeric(12, 2);
  v_breakfast numeric(12, 2);
  v_divisor numeric;
  v_sc_rate numeric;
  v_changes jsonb;
  v_move_id uuid;
begin
  if v_property_id is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if not public.has_permission('fo.actions') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'ROOM_MOVE_REASON_REQUIRED';
  end if;
  if p_old_room_status not in ('CLEAN', 'DIRTY', 'OUT_OF_ORDER') then
    raise exception 'INVALID_OLD_ROOM_STATUS';
  end if;
  if p_rate_action not in ('KEEP_OLD', 'USE_NEW', 'CUSTOM') then
    raise exception 'INVALID_RATE_ACTION';
  end if;

  select * into v_res
    from public.reservations
   where id = p_reservation_id and property_id = v_property_id
   for update;
  if v_res.id is null then
    raise exception 'RESERVATION_NOT_FOUND';
  end if;
  if v_res.status <> 'IN_HOUSE' then
    raise exception 'ROOM_MOVE_REQUIRES_IN_HOUSE';
  end if;
  if v_res.room_id = p_to_room_id then
    raise exception 'ROOM_MOVE_SAME_ROOM';
  end if;

  select * into v_room
    from public.rooms
   where id = p_to_room_id and property_id = v_property_id
   for update;
  if v_room.id is null then
    raise exception 'TARGET_ROOM_NOT_FOUND';
  end if;
  if v_room.status <> 'CLEAN' then
    raise exception 'TARGET_ROOM_NOT_CLEAN';
  end if;

  if v_res.room_id is not null then
    select * into v_old_room
      from public.rooms
     where id = v_res.room_id and property_id = v_property_id
     for update;
  end if;

  select * into v_prop from public.properties where id = v_property_id;

  -- Anti-conflict: target room must be free from the current business date
  -- through the reservation check-out.
  if exists (
    select 1
      from public.reservations r
     where r.property_id = v_property_id
       and r.room_id = p_to_room_id
       and r.id <> v_res.id
       and r.status in ('CONFIRMED', 'IN_HOUSE')
       and r.check_in < v_res.check_out
       and r.check_out > v_prop.current_business_date
  ) then
    raise exception 'TARGET_ROOM_OCCUPIED';
  end if;

  v_old_rate := v_res.room_rate;
  if p_rate_action = 'KEEP_OLD' then
    v_new_rate := v_old_rate;
  elsif p_rate_action = 'USE_NEW' then
    select base_rate into v_new_rate
      from public.room_types
     where id = v_room.room_type_id;
  else
    v_new_rate := coalesce(p_custom_rate, 0);
  end if;

  if v_new_rate is null or v_new_rate <= 0 then
    raise exception 'INVALID_NEW_RATE';
  end if;

  v_gross := round(v_new_rate * v_res.nights, 2);
  v_sc_rate := case when v_prop.service_charge_enabled then v_prop.service_charge_rate else 0 end;

  if v_prop.tax_mode = 'INCLUSIVE' then
    v_total := v_gross;
    v_divisor := (1 + v_sc_rate / 100) * (1 + v_prop.pb1_rate / 100);
    v_base := round(v_total / v_divisor, 2);
    v_service := round(v_base * v_sc_rate / 100, 2);
    v_pb1 := round((v_base + v_service) * v_prop.pb1_rate / 100, 2);
    v_room_total := v_base;
  else
    v_room_total := v_gross;
    v_service := round(v_room_total * v_sc_rate / 100, 2);
    v_pb1 := round((v_room_total + v_service) * v_prop.pb1_rate / 100, 2);
    v_total := round(v_room_total + v_service + v_pb1, 2);
  end if;

  v_breakfast := case
    when v_res.breakfast_pax > 0 then
      least(v_total, round(v_res.breakfast_rate_per_pax * v_res.breakfast_pax * v_res.nights, 2))
    else 0
  end;

  update public.reservations
     set room_id = p_to_room_id,
         room_type_id = v_room.room_type_id,
         room_rate = v_new_rate,
         room_total = v_room_total,
         service_charge = v_service,
         pb1 = v_pb1,
         total_amount = v_total,
         breakfast_allocation = v_breakfast
   where id = v_res.id;

  if v_old_room.id is not null then
    update public.rooms
       set status = p_old_room_status::public.room_status,
           ooo_reason = case when p_old_room_status = 'OUT_OF_ORDER' then p_reason else null end
     where id = v_old_room.id;
  end if;

  update public.rooms
     set status = 'OCCUPIED',
         ooo_reason = null
   where id = v_room.id;

  insert into public.room_moves (
    property_id, reservation_id, from_room_id, to_room_id,
    from_room_type_id, to_room_type_id, old_room_status, rate_action,
    old_rate, new_rate, reason, business_date, moved_by
  ) values (
    v_property_id, v_res.id, v_res.room_id, v_room.id,
    v_res.room_type_id, v_room.room_type_id, p_old_room_status, p_rate_action,
    v_old_rate, v_new_rate, p_reason, v_prop.current_business_date, auth.uid()
  ) returning id into v_move_id;

  v_changes := jsonb_build_object(
    'room', jsonb_build_object('old', coalesce(v_old_room.room_number, ''), 'new', v_room.room_number),
    'room_type', jsonb_build_object(
      'old', (select name from public.room_types where id = v_res.room_type_id),
      'new', (select name from public.room_types where id = v_room.room_type_id)
    ),
    'room_rate', jsonb_build_object('old', v_old_rate, 'new', v_new_rate)
  );

  if v_old_rate <> v_new_rate then
    v_changes := v_changes || jsonb_build_object(
      'room_total', jsonb_build_object('old', v_res.room_total, 'new', v_room_total),
      'service_charge', jsonb_build_object('old', v_res.service_charge, 'new', v_service),
      'pb1', jsonb_build_object('old', v_res.pb1, 'new', v_pb1),
      'total_amount', jsonb_build_object('old', v_res.total_amount, 'new', v_total),
      'breakfast_allocation', jsonb_build_object('old', v_res.breakfast_allocation, 'new', v_breakfast)
    );
  end if;

  insert into public.reservation_change_logs (
    property_id, reservation_id, action_type, changes, reason, business_date, changed_by
  ) values (
    v_property_id, v_res.id, 'ROOM_MOVE', v_changes, p_reason, v_prop.current_business_date, auth.uid()
  );

  return jsonb_build_object(
    'move_id', v_move_id,
    'from_room', coalesce(v_old_room.room_number, ''),
    'to_room', v_room.room_number,
    'old_rate', v_old_rate,
    'new_rate', v_new_rate,
    'total_amount', v_total
  );
end;
$$;

revoke all on function public.move_room(uuid, uuid, text, text, numeric, text) from public;
grant execute on function public.move_room(uuid, uuid, text, text, numeric, text) to authenticated;
