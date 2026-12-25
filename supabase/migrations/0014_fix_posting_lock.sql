-- Release v1.9.1 — Fix posting date lock trigger on folio_charges
-- Memisahkan validasi verified shift khusus ke tabel payments agar
-- folio_charges tidak error: record "new" has no field "shift_id".

-- 1. Trigger umum untuk validasi business_date (folio_charges & payments)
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

-- 2. Trigger khusus tabel payments untuk mengunci shift yang sudah VERIFIED
create or replace function public.enforce_verified_shift_lock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shift_verified boolean := false;
begin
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

revoke all on function public.enforce_posting_date_lock() from public;
grant execute on function public.enforce_posting_date_lock() to authenticated, anon;

revoke all on function public.enforce_verified_shift_lock() from public;
grant execute on function public.enforce_verified_shift_lock() to authenticated, anon;

-- Reload schema cache API
NOTIFY pgrst, 'reload schema';
