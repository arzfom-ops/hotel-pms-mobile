-- Release v1.5 — Upgraded Shift Handover.
-- Apply after 0007 when upgrading an existing database.
--
--   1. shifts.shift_type (MORNING / AFTERNOON / NIGHT / LONG_SHIFT)
--   2. shifts.business_date backfilled from opened_at in the property timezone
--   3. Petty cash float (cash_float) vs Finance cash drop (cash_drop)
--   4. Non-cash expected totals (QRIS / Transfer / EDC)
--   5. Blind-count denomination snapshot (JSONB)
--
-- The shifts table already exists in 0001_init.sql, so this migration only
-- alters it. No CREATE TABLE public.shifts here.

-- ------------------------------------------------------- shift identity

alter table public.shifts
  add column if not exists shift_type text not null default 'MORNING',
  add column if not exists business_date date;

alter table public.shifts drop constraint if exists shifts_shift_type_check;
alter table public.shifts
  add constraint shifts_shift_type_check
  check (shift_type in ('MORNING', 'AFTERNOON', 'NIGHT', 'LONG_SHIFT'));

-- Backfill the hotel day for historical shifts using the property timezone.
update public.shifts s
   set business_date = (s.opened_at at time zone p.timezone)::date
  from public.properties p
 where p.id = s.property_id
   and s.business_date is null;

-- --------------------------------------------------- cash float and drop

alter table public.shifts
  add column if not exists cash_float numeric(12, 2) not null default 0,
  add column if not exists cash_drop numeric(12, 2) not null default 0,
  add column if not exists expected_qris numeric(12, 2) not null default 0,
  add column if not exists expected_transfer numeric(12, 2) not null default 0,
  add column if not exists expected_edc numeric(12, 2) not null default 0,
  add column if not exists denominations jsonb not null default '{}'::jsonb;

alter table public.shifts drop constraint if exists shifts_cash_float_check;
alter table public.shifts
  add constraint shifts_cash_float_check check (cash_float >= 0);

alter table public.shifts drop constraint if exists shifts_cash_drop_check;
alter table public.shifts
  add constraint shifts_cash_drop_check check (cash_drop >= 0);

-- opening_cash was the pre-v1.5 petty cash float, so keep historical rows
-- consistent instead of resetting them to the column default.
update public.shifts
   set cash_float = opening_cash
 where cash_float = 0
   and opening_cash > 0;

-- ------------------------------------------------------------ lookup path

create index if not exists shifts_property_business_date_idx
  on public.shifts (property_id, business_date desc);
