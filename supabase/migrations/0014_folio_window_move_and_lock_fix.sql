-- Release v1.9.3 — Folio Utama / Folio Kedua moves.
--
--   1. The verified-shift lock lives in its own trigger function
--      public.enforce_verified_shift_lock() and is attached to public.payments
--      only, so folio_charges never references new.shift_id / old.shift_id.
--   2. public.enforce_posting_date_lock() keeps guarding both tables and now
--      exempts a folio-window-only move: flipping folio_window between 'A'
--      (Folio Utama) and 'B' (Folio Kedua) is allowed on a closed business date
--      and on a verified shift, as long as the stay is not CHECKED_OUT yet.
--   3. payments.folio_window is guaranteed to exist with the same contract as
--      folio_charges ('A' | 'B'), plus the UPDATE policy the move needs.
--
-- The database values stay 'A' and 'B'; only the UI labels change.
-- Every statement is idempotent so the migration can be re-run safely.

-- ------------------------------------------------------- folio_window column

alter table public.payments
  add column if not exists folio_window text not null default 'A';

alter table public.folio_charges
  add column if not exists folio_window text not null default 'A';

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'payments_window_check'
       and conrelid = 'public.payments'::regclass
  ) then
    alter table public.payments
      add constraint payments_window_check check (folio_window in ('A', 'B'));
  end if;
end;
$$;

create index if not exists payments_window_idx
  on public.payments (reservation_id, folio_window);

-- Moving a payment between Folio Utama and Folio Kedua is an UPDATE of
-- folio_window, so payments needs an UPDATE policy (v1.0–v1.9.2 only shipped
-- select/insert/delete). The permission set mirrors folio_charges_update plus
-- fo.actions, the gate used by moveFolioPayment().
drop policy if exists payments_update on public.payments;
create policy payments_update on public.payments
  for update to authenticated
  using (
    property_id = public.current_property_id()
    and (
      public.has_permission('today')
      or public.has_permission('fo.actions')
      or public.has_permission('finance')
    )
  )
  with check (
    property_id = public.current_property_id()
    and (
      public.has_permission('today')
      or public.has_permission('fo.actions')
      or public.has_permission('finance')
    )
  );

-- ------------------------------------------------ posting date lock (v1.9.3)

-- Business-date guard for folio_charges and payments. It never touches
-- shift_id: the verified-shift rule lives in enforce_verified_shift_lock().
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
  v_stay_open boolean;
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

    return new;
  end if;

  if tg_op = 'UPDATE' and new.folio_window is distinct from old.folio_window then
    select coalesce(r.status <> 'CHECKED_OUT', false)
      into v_stay_open
      from public.reservations r
     where r.id = new.reservation_id;

    if coalesce(v_stay_open, false) then
      if tg_table_name = 'folio_charges' then
        if new.property_id is not distinct from old.property_id
           and new.reservation_id is not distinct from old.reservation_id
           and new.category is not distinct from old.category
           and new.description is not distinct from old.description
           and new.quantity is not distinct from old.quantity
           and new.unit_price is not distinct from old.unit_price
           and new.amount is not distinct from old.amount
           and new.tax_amount is not distinct from old.tax_amount
           and new.business_date is not distinct from old.business_date
           and new.is_room_night_charge is not distinct from old.is_room_night_charge then
          return new;
        end if;
      elsif tg_table_name = 'payments' then
        if new.property_id is not distinct from old.property_id
           and new.reservation_id is not distinct from old.reservation_id
           and new.method is not distinct from old.method
           and new.amount is not distinct from old.amount
           and new.shift_id is not distinct from old.shift_id
           and new.business_date is not distinct from old.business_date
           and new.reference is not distinct from old.reference
           and coalesce(old.method, '') <> 'OTA_COLLECT' then
          return new;
        end if;
      end if;
    end if;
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

-- ------------------------------------------- verified shift lock (payments)

-- Only public.payments carries shift_id, so this rule is a dedicated trigger.
create or replace function public.enforce_verified_shift_lock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shift_verified boolean := false;
  v_stay_open boolean;
begin
  if tg_op = 'UPDATE' and new.folio_window is distinct from old.folio_window then
    select coalesce(r.status <> 'CHECKED_OUT', false)
      into v_stay_open
      from public.reservations r
     where r.id = new.reservation_id;

    if coalesce(v_stay_open, false)
       and new.property_id is not distinct from old.property_id
       and new.reservation_id is not distinct from old.reservation_id
       and new.method is not distinct from old.method
       and new.amount is not distinct from old.amount
       and new.shift_id is not distinct from old.shift_id
       and new.business_date is not distinct from old.business_date
       and new.reference is not distinct from old.reference
       and coalesce(old.method, '') <> 'OTA_COLLECT' then
      return new;
    end if;
  end if;

  if tg_op in ('INSERT', 'UPDATE') and new.shift_id is not null then
    select exists (
      select 1 from public.shifts s where s.id = new.shift_id and s.status = 'VERIFIED'
    ) into v_shift_verified;
    if v_shift_verified then
      raise exception 'POSTING_DATE_LOCKED' using errcode = 'P0001';
    end if;
  end if;

  if tg_op in ('UPDATE', 'DELETE') and old.shift_id is not null then
    select exists (
      select 1 from public.shifts s where s.id = old.shift_id and s.status = 'VERIFIED'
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

drop trigger if exists payments_verified_shift_lock on public.payments;
create trigger payments_verified_shift_lock
  before insert or update or delete on public.payments
  for each row execute function public.enforce_verified_shift_lock();

-- Defensive: earlier drafts attached a shift lock to folio_charges.
drop trigger if exists folio_charges_verified_shift_lock on public.folio_charges;

revoke all on function public.enforce_verified_shift_lock() from public;
grant execute on function public.enforce_verified_shift_lock() to authenticated, anon;

-- Reload schema cache API
NOTIFY pgrst, 'reload schema';
