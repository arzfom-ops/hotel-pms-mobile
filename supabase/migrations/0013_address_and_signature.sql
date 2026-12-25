-- Release v1.9 — Guest address, paperless hybrid check-in signature.
-- Apply after 0012 when upgrading an existing database.
--
--   1. guests.address stores the e-KTP address captured by the front desk
--   2. reservations gains the check-in signature snapshot + 15-minute QR token
--   3. private `guest-signatures` bucket: 200 KB cap, PNG only
--   4. Storage RLS so a property can only touch objects under its own folder
--   5. SECURITY DEFINER RPCs for the public guest signing flow (no login needed)
--
-- Every statement is idempotent so the migration can be re-run safely.

-- ------------------------------------------------------------- guest address

alter table public.guests add column if not exists address text;

-- ------------------------------------------------------ signature tracking

alter table public.reservations add column if not exists signature_path text;
alter table public.reservations add column if not exists signed_at timestamptz;
alter table public.reservations add column if not exists signature_token uuid;
alter table public.reservations add column if not exists signature_token_expires_at timestamptz;

create index if not exists reservations_signature_token_idx
  on public.reservations (signature_token)
  where signature_token is not null;

-- ------------------------------------------------------------- private bucket

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('guest-signatures', 'guest-signatures', false, 204800, array['image/png'])
on conflict (id) do nothing;

-- ---------------------------------------------------------- storage policies

-- Object names are `{property_id}/{reservation_id}.png`, so the first folder
-- segment must match the caller's property. Reading or writing a signature
-- requires the same front-office permissions that gate the folio screen.
drop policy if exists guest_signatures_select on storage.objects;
create policy guest_signatures_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'guest-signatures'
    and (storage.foldername(name))[1] = public.current_property_id()::text
    and (public.has_permission('fo.actions') or public.has_permission('today'))
  );

drop policy if exists guest_signatures_insert on storage.objects;
create policy guest_signatures_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'guest-signatures'
    and (storage.foldername(name))[1] = public.current_property_id()::text
    and (public.has_permission('fo.actions') or public.has_permission('today'))
  );

drop policy if exists guest_signatures_update on storage.objects;
create policy guest_signatures_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'guest-signatures'
    and (storage.foldername(name))[1] = public.current_property_id()::text
    and (public.has_permission('fo.actions') or public.has_permission('today'))
  )
  with check (
    bucket_id = 'guest-signatures'
    and (storage.foldername(name))[1] = public.current_property_id()::text
    and (public.has_permission('fo.actions') or public.has_permission('today'))
  );

-- --------------------------------------------- public guest signing RPCs

-- Returns a non-sensitive registration-card summary for a live QR token.
-- Invalid or expired tokens resolve to NULL so the public page can show a
-- friendly message without leaking whether a reservation exists.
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
    'already_signed', v_row.signature_path is not null
  );
end;
$$;

revoke all on function public.get_signature_request(uuid) from public;
grant execute on function public.get_signature_request(uuid) to anon, authenticated, service_role;

-- Stores the uploaded PNG path and burns the QR token. The path must stay
-- inside the reservation's own property folder so a forged token cannot point
-- the folio at another property's object.
create or replace function public.complete_guest_signature(
  p_token uuid,
  p_signature_path text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reservation public.reservations;
  v_signed_at timestamptz := now();
begin
  if p_signature_path is null or btrim(p_signature_path) = '' then
    raise exception 'SIGNATURE_PATH_REQUIRED' using errcode = 'P0001';
  end if;

  select * into v_reservation
    from public.reservations
   where signature_token = p_token
     and signature_token_expires_at is not null
     and signature_token_expires_at > now()
     and status = 'CONFIRMED'
   limit 1;

  if v_reservation.id is null then
    raise exception 'SIGNATURE_TOKEN_INVALID' using errcode = 'P0001';
  end if;

  if p_signature_path !~ ('^' || v_reservation.property_id::text || '/[A-Za-z0-9-]+\.png$') then
    raise exception 'SIGNATURE_PATH_INVALID' using errcode = 'P0001';
  end if;

  update public.reservations
     set signature_path = p_signature_path,
         signed_at = v_signed_at,
         signature_token = null,
         signature_token_expires_at = null
   where id = v_reservation.id;

  return jsonb_build_object(
    'ok', true,
    'reservation_id', v_reservation.id,
    'signed_at', v_signed_at
  );
end;
$$;

revoke all on function public.complete_guest_signature(uuid, text) from public;
grant execute on function public.complete_guest_signature(uuid, text) to anon, authenticated, service_role;
