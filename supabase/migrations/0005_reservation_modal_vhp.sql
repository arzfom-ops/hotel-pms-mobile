-- Release v1.2 — VHP-style reservation modal.
-- Apply after 0004 when upgrading an existing database.
--
--   1. Guest identity fields used by the reservation modal (title, nationality)
--   2. Reservation guarantee / segment columns
--   3. Room availability index for the anti-overlap room filter
--   4. EDC as a first-class payment method (card terminal at the desk)

-- ------------------------------------------------------ guest identity

alter table public.guests
  add column if not exists title text not null default 'Mr.',
  add column if not exists nationality text not null default 'INA';

alter table public.guests drop constraint if exists guests_title_check;
alter table public.guests
  add constraint guests_title_check check (title in ('Mr.', 'Mrs.', 'Ms.'));

-- ISO 3166-1 alpha-3, e.g. INA (Indonesia), SGP (Singapore), MYS (Malaysia).
alter table public.guests drop constraint if exists guests_nationality_check;
alter table public.guests
  add constraint guests_nationality_check check (nationality ~ '^[A-Z]{3}$');

-- ------------------------------------------- reservation guarantee/segment

alter table public.reservations
  add column if not exists guarantee_type text not null default 'GUARANTEED',
  add column if not exists segment text not null default 'WALK_IN';

alter table public.reservations drop constraint if exists reservations_guarantee_type_check;
alter table public.reservations
  add constraint reservations_guarantee_type_check
  check (guarantee_type in ('GUARANTEED', 'SIX_PM_RELEASE', 'TENTATIVE'));

alter table public.reservations drop constraint if exists reservations_segment_check;
alter table public.reservations
  add constraint reservations_segment_check
  check (segment in ('WALK_IN', 'CORPORATE', 'OTA', 'VIP'));

-- Advance bookings may be stored without a physical room until assignment.
alter table public.reservations alter column room_id drop not null;

-- Anti-overlap room filter: property + room + date window lookups.
create index if not exists reservations_room_window_idx
  on public.reservations (property_id, room_id, check_in, check_out);

-- --------------------------------------------------------- EDC payments

-- `add value` is idempotent on PostgreSQL 12+ (Supabase runs 15+). The new
-- label is not used in this transaction, which keeps the migration safe.
alter type public.payment_method add value if not exists 'EDC';

-- --------------------------------------------------------------- backfill

-- Existing rows already received the column defaults; normalise empty strings
-- that may have been written before the constraints existed.
update public.guests
   set title = 'Mr.'
 where coalesce(trim(title), '') = '';

update public.guests
   set nationality = 'INA'
 where coalesce(trim(nationality), '') = '';
