-- Release v1.1 operational controls:
--   1. Guest double-input check + blacklist
--   2. Split bill (Folio A / Folio B)
--   3. Check-out lock, owner force check-out ("Tagihan Gantung") and posting-date lock
-- Apply after 0002 when upgrading an existing database.

-- ------------------------------------------------------- guests & blacklist

alter table public.guests
  add column if not exists is_blacklisted boolean not null default false,
  add column if not exists blacklist_reason text,
  add column if not exists notes text;

-- Receptionist search runs on name, phone and ID number (KTP / passport).
create index if not exists guests_property_name_idx
  on public.guests (property_id, lower(full_name));
create index if not exists guests_property_phone_idx
  on public.guests (property_id, phone);
create index if not exists guests_property_id_number_idx
  on public.guests (property_id, id_number);
create index if not exists guests_property_blacklist_idx
  on public.guests (property_id, is_blacklisted)
  where is_blacklisted;

-- Blacklist can be toggled by Owner / settings.manage staff, not only front office.
create policy guests_update_blacklist on public.guests
  for update to authenticated
  using (property_id = public.current_property_id() and public.has_permission('settings.manage'))
  with check (property_id = public.current_property_id() and public.has_permission('settings.manage'));

-- ------------------------------------------------------------ split bill

alter table public.folio_charges
  add column if not exists folio_window text not null default 'A';
alter table public.payments
  add column if not exists folio_window text not null default 'A';

alter table public.folio_charges
  add constraint folio_charges_window_check check (folio_window in ('A', 'B'));
alter table public.payments
  add constraint payments_window_check check (folio_window in ('A', 'B'));

create index if not exists folio_charges_window_idx
  on public.folio_charges (reservation_id, folio_window);
create index if not exists payments_window_idx
  on public.payments (reservation_id, folio_window);

-- Moving a charge between Folio A and Folio B is an update of folio_window.
create policy folio_charges_update on public.folio_charges
  for update to authenticated
  using (property_id = public.current_property_id() and (public.has_permission('today') or public.has_permission('finance')))
  with check (property_id = public.current_property_id() and (public.has_permission('today') or public.has_permission('finance')));

-- ------------------------------------------ force check-out / tagihan gantung

alter table public.reservations
  add column if not exists force_checkout_reason text,
  add column if not exists force_checked_out_by uuid references public.staff (id) on delete set null,
  add column if not exists force_checked_out_at timestamptz;

create index if not exists reservations_checked_out_idx
  on public.reservations (property_id, status)
  where status = 'CHECKED_OUT';

-- Owner / settings.manage may force check-out a reservation with an unpaid balance.
create policy reservations_update_force on public.reservations
  for update to authenticated
  using (property_id = public.current_property_id() and public.has_permission('settings.manage'))
  with check (property_id = public.current_property_id() and public.has_permission('settings.manage'));

-- ------------------------------------------------------- posting date lock

-- A posting is locked when it was made on an earlier business day in the
-- property timezone, or when the payment belongs to a verified shift.
create or replace function public.posting_is_locked(
  p_property_id uuid,
  p_posting_at timestamptz,
  p_shift_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (p_posting_at at time zone p.timezone)::date < (now() at time zone p.timezone)::date,
    true
  )
  or exists (
    select 1 from public.shifts s
    where s.id = p_shift_id and s.status = 'VERIFIED'
  )
  from public.properties p
  where p.id = p_property_id;
$$;

create or replace function public.enforce_posting_date_lock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_locked boolean;
begin
  if tg_op = 'INSERT' then
    v_locked := public.posting_is_locked(
      new.property_id,
      new.created_at,
      case when tg_table_name = 'payments' then new.shift_id else null end
    );
  elsif tg_op = 'UPDATE' then
    v_locked := public.posting_is_locked(
        old.property_id,
        old.created_at,
        case when tg_table_name = 'payments' then old.shift_id else null end
      )
      or public.posting_is_locked(
        new.property_id,
        new.created_at,
        case when tg_table_name = 'payments' then new.shift_id else null end
      );
  else
    v_locked := public.posting_is_locked(
      old.property_id,
      old.created_at,
      case when tg_table_name = 'payments' then old.shift_id else null end
    );
  end if;

  if v_locked then
    raise exception 'POSTING_DATE_LOCKED' using errcode = 'P0001';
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

revoke all on function public.posting_is_locked(uuid, timestamptz, uuid) from public;
revoke all on function public.enforce_posting_date_lock() from public;
grant execute on function public.posting_is_locked(uuid, timestamptz, uuid) to authenticated, anon;
grant execute on function public.enforce_posting_date_lock() to authenticated, anon;
