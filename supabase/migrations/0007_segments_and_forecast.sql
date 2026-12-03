-- Release v1.4 — Expanded market segments, property segment defaults, and
-- a fast 7-day room forecast query path.
-- Apply after 0006 when upgrading an existing database.
--
--   1. reservations.segment accepts all 7 market segments (TEXT + CHECK, no enum)
--   2. properties.active_segments / properties.default_segment
--   3. reservations_forecast_idx for room-type availability windows

-- ------------------------------------------------------ market segments

alter table public.reservations drop constraint if exists reservations_segment_check;
alter table public.reservations
  add constraint reservations_segment_check
  check (segment in (
    'WALK_IN',
    'INDIVIDUAL',
    'CORPORATE',
    'GOVERNMENT',
    'OTA',
    'TRAVEL_AGENT',
    'VIP'
  ));

-- ------------------------------------------------- property segment config

alter table public.properties
  add column if not exists active_segments jsonb not null
    default '["WALK_IN","INDIVIDUAL","CORPORATE","GOVERNMENT","OTA","TRAVEL_AGENT","VIP"]'::jsonb,
  add column if not exists default_segment text not null default 'WALK_IN';

alter table public.properties drop constraint if exists properties_default_segment_check;
alter table public.properties
  add constraint properties_default_segment_check
  check (default_segment in (
    'WALK_IN',
    'INDIVIDUAL',
    'CORPORATE',
    'GOVERNMENT',
    'OTA',
    'TRAVEL_AGENT',
    'VIP'
  ));

-- Normalise rows written before the constraint existed.
update public.properties
   set active_segments = '["WALK_IN","INDIVIDUAL","CORPORATE","GOVERNMENT","OTA","TRAVEL_AGENT","VIP"]'::jsonb
 where jsonb_typeof(active_segments) is distinct from 'array';

update public.properties
   set active_segments = '["WALK_IN","INDIVIDUAL","CORPORATE","GOVERNMENT","OTA","TRAVEL_AGENT","VIP"]'::jsonb
 where jsonb_typeof(active_segments) = 'array'
   and jsonb_array_length(active_segments) = 0;

update public.properties
   set default_segment = 'WALK_IN'
 where default_segment is null
    or default_segment not in (
      'WALK_IN','INDIVIDUAL','CORPORATE','GOVERNMENT','OTA','TRAVEL_AGENT','VIP'
    );

-- ------------------------------------------------------- 7-day forecast

-- Availability is counted per room type (including Unassigned reservations),
-- so the forecast reads CONFIRMED / IN_HOUSE stays for a date window.
create index if not exists reservations_forecast_idx
  on public.reservations (property_id, room_type_id, status, check_in, check_out);
