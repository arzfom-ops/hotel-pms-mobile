-- v1.13.2 — Standardised hotel booking sources.
--
-- `reservations.source` (from 0001 as `public.booking_source enum
-- ('WALK_IN','DIRECT_WA','OTA')`) now carries the eight hospitality sources the
-- front desk actually uses. The column is converted to `text` guarded by a
-- check constraint so the vocabulary can grow without an enum migration on a
-- live database, and legacy keys are normalised onto the new set before the
-- constraint is installed. Existing WALK_IN and OTA rows stay 100% valid.

-- ------------------------------------------------ drop legacy guard rails

alter table public.reservations
  drop constraint if exists reservations_source_check;

-- ------------------------------------------- enum column -> text + check

do $$
declare
  v_udt text;
begin
  select c.udt_name
    into v_udt
    from information_schema.columns c
   where c.table_schema = 'public'
     and c.table_name = 'reservations'
     and c.column_name = 'source';

  -- Fresh installs already end up here as `public.booking_source`; converting
  -- to text keeps the eight labels readable by PostgREST without a cast.
  if v_udt = 'booking_source' then
    alter table public.reservations alter column source drop default;
    alter table public.reservations alter column source type text using source::text;
    alter table public.reservations alter column source set default 'WALK_IN';
    alter table public.reservations alter column source set not null;
  end if;
end $$;

-- ------------------------------------------------ legacy value normalisation

-- v1.0–v1.13.1 shipped DIRECT_WA for WhatsApp/phone bookings; v1.13.2 calls it
-- PHONE_WA. Rows written by an older build must not violate the new constraint.
update public.reservations set source = 'PHONE_WA' where source in ('DIRECT_WA', 'WA', 'WHATSAPP', 'PHONE');
update public.reservations set source = 'OTA' where source in ('ONLINE_TRAVEL_AGENT', 'CHANNEL');
update public.reservations set source = 'TRAVEL_AGENT' where source in ('AGENT', 'TRAVEL_AGENTS');
update public.reservations set source = 'SOCIAL_MEDIA' where source in ('SOCIAL', 'IG', 'INSTAGRAM');
update public.reservations set source = 'WEBSITE' where source in ('DIRECT', 'WEB', 'DIRECT_BOOKING');
update public.reservations set source = 'WALK_IN' where source is null or btrim(source) = '';
update public.reservations
   set source = upper(btrim(source))
 where source <> upper(btrim(source));

-- ---------------------------------------------------------- the 8 sources

-- The constraint is only installed once every row fits, mirroring 0021: a
-- hotel that typed a free-form source into an old build can never make this
-- migration fail, it just gets a notice to review that row.
do $$
declare
  v_unknown text;
begin
  select string_agg(distinct source, ', ')
    into v_unknown
    from public.reservations
   where source not in (
     'WALK_IN', 'PHONE_WA', 'EMAIL', 'WEBSITE',
     'SOCIAL_MEDIA', 'SALES', 'TRAVEL_AGENT', 'OTA'
   );

  if v_unknown is not null then
    raise notice 'reservations_source_check skipped — unknown source values: %', v_unknown;
    return;
  end if;

  alter table public.reservations drop constraint if exists reservations_source_check;
  alter table public.reservations
    add constraint reservations_source_check
    check (
      source in (
        'WALK_IN',       -- Walk-In (tamu datang langsung ke front desk)
        'PHONE_WA',      -- Phone / WhatsApp
        'EMAIL',         -- Email
        'WEBSITE',       -- Direct Website (booking engine / form properti)
        'SOCIAL_MEDIA',  -- Social Media (Instagram, Facebook, TikTok, …)
        'SALES',         -- Sales (sales call, corporate canvassing)
        'TRAVEL_AGENT',  -- Travel Agent Offline (biro perjalanan)
        'OTA'            -- Online Travel Agent (nama channel di kolom ota_name)
      )
    );
end $$;

create index if not exists reservations_source_idx
  on public.reservations (property_id, source);

-- The old enum type is no longer referenced by the column. It is kept (never
-- dropped) so any external client that still holds a cast keeps working.
do $$
begin
  if exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
              where n.nspname = 'public' and t.typname = 'booking_source') then
    alter type public.booking_source add value if not exists 'PHONE_WA';
    alter type public.booking_source add value if not exists 'EMAIL';
    alter type public.booking_source add value if not exists 'WEBSITE';
    alter type public.booking_source add value if not exists 'SOCIAL_MEDIA';
    alter type public.booking_source add value if not exists 'SALES';
    alter type public.booking_source add value if not exists 'TRAVEL_AGENT';
  end if;
end $$;

notify pgrst, 'reload schema';
