-- Release v1.13.0 — per-night rate override for multi-night stays.
-- Apply after 0019 when upgrading an existing database.
--
--   1. reservations.nightly_rates (jsonb, nullable): ordered array of
--      { "date": "YYYY-MM-DD", "rate": number } entries describing the price of
--      each night when a stay is sold below/above the flat room_rate
--      (weekday vs weekend, negotiated nights, corporate slabs).
--   2. A check constraint keeps the column an array, so a malformed payload can
--      never reach the folio/invoice readers.
--   3. get_signature_request() also returns `ota`, so the public signing page
--      can hide the room rate on an OTA stay (v1.13 confidentiality rule).
--
-- The column stays nullable on purpose: null means "one flat rate for every
-- night" (room_rate × nights), which is the behaviour of v1.0–v1.12.2. Room
-- totals keep living in reservations.room_total so Finance, Income Audit and
-- every revenue report continue to read the actual net OTA room revenue.
--
-- Every statement is idempotent so the migration can be re-run safely.

alter table public.reservations add column if not exists nightly_rates jsonb;

alter table public.reservations
  drop constraint if exists reservations_nightly_rates_array_check;
alter table public.reservations
  add constraint reservations_nightly_rates_array_check
  check (nightly_rates is null or jsonb_typeof(nightly_rates) = 'array');

-- Same contract as 0013, plus the OTA flag. Rate fields are still included
-- because direct guests may see them; the page masks them for OTA stays.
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
    'already_signed', v_row.signature_path is not null
  );
end;
$$;

revoke all on function public.get_signature_request(uuid) from public;
grant execute on function public.get_signature_request(uuid) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
