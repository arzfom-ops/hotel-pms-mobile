-- Release v1.14.2 — Customisable house rules per property with built-in fallback.
-- Apply after 0023 when upgrading an existing database.
--
--   1. properties.house_rules (jsonb, nullable): ordered array of rule strings
--      shown on the Guest Registration Card, the check-in signature modal, the
--      public QR signing page and (optionally) the Reservation Confirmation PDF.
--   2. A check constraint keeps the column an array, so a malformed payload can
--      never reach the guest-facing documents.
--   3. properties.show_house_rules_on_confirmation (boolean, default false):
--      opt-in switch for the compact "Ketentuan Menginap" block on the
--      reservation confirmation letter. Default false keeps every existing
--      property's confirmation letter exactly as it was in v1.0–v1.14.1.
--   4. get_signature_request() also returns `house_rules`, so the public QR
--      signing page can render the property's real rules before the guest signs.
--
-- The column stays nullable on purpose: null means "use the six built-in
-- hospitality defaults", so existing and newly provisioned properties keep
-- working without any backfill.
--
-- Every statement is idempotent so the migration can be re-run safely.

alter table public.properties add column if not exists house_rules jsonb;

alter table public.properties
  drop constraint if exists properties_house_rules_array_check;
alter table public.properties
  add constraint properties_house_rules_array_check
  check (house_rules is null or jsonb_typeof(house_rules) = 'array');

alter table public.properties
  add column if not exists show_house_rules_on_confirmation boolean not null default false;

comment on column public.properties.house_rules is
  'Ordered house-rule strings. null = the six built-in hospitality defaults.';
comment on column public.properties.show_house_rules_on_confirmation is
  'Print the compact Ketentuan Menginap block on the Reservation Confirmation PDF.';

-- Same contract as 0020, plus the property house rules for the public sign page.
create or replace function public.get_signature_request(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row record;
begin
  select r.id,
         r.status,
         r.check_in,
         r.check_out,
         r.nights,
         r.total_amount,
         r.signature_path,
         r.signed_at,
         r.segment,
         r.source,
         r.ota_name,
         p.name as property_name,
         p.house_rules as house_rules,
         g.full_name as guest_name,
         rm.room_number,
         rt.name as room_type
    into v_row
    from public.reservations r
    join public.properties p on p.id = r.property_id
    join public.guests g on g.id = r.guest_id
    left join public.rooms rm on rm.id = r.room_id
    left join public.room_types rt on rt.id = r.room_type_id
   where r.signature_token = p_token
     and r.signature_token_expires_at is not null
     and r.signature_token_expires_at > now()
     and r.status = 'CONFIRMED'
   limit 1;

  if v_row.id is null then
    return null;
  end if;

  return jsonb_build_object(
    'reservation_id', v_row.id,
    'property_name', v_row.property_name,
    'guest_name', v_row.guest_name,
    'room_number', v_row.room_number,
    'room_type', v_row.room_type,
    'check_in', v_row.check_in,
    'check_out', v_row.check_out,
    'nights', v_row.nights,
    'total_amount', v_row.total_amount,
    'ota', (v_row.segment = 'OTA'
            or v_row.source = 'OTA'
            or coalesce(btrim(v_row.ota_name), '') <> ''),
    'already_signed', v_row.signature_path is not null,
    'house_rules', v_row.house_rules
  );
end;
$$;

revoke all on function public.get_signature_request(uuid) from public;
grant execute on function public.get_signature_request(uuid) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
