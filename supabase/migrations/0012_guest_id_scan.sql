-- Release v1.8 — e-KTP scanner, AI vision auto-fill, compressed private ID storage.
-- Apply after 0011 when upgrading an existing database.
--
--   1. guests.id_card_path stores the object path inside the private bucket
--   2. private `guest-ids` bucket: 500 KB cap, JPEG/WebP only
--   3. Storage RLS so a property can only touch objects under its own folder
--
-- Every statement is idempotent so the migration can be re-run safely.

-- ------------------------------------------------------- guest ID card column

alter table public.guests add column if not exists id_card_path text;

-- ------------------------------------------------------------- private bucket

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('guest-ids', 'guest-ids', false, 524288, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- ---------------------------------------------------------- storage policies

-- Object names are `{property_id}/{guest_id}.jpg`, so the first folder segment
-- must match the caller's property. Reading a saved KTP requires the same
-- front-office permissions that gate the folio screen.
drop policy if exists guest_ids_select on storage.objects;
create policy guest_ids_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'guest-ids'
    and (storage.foldername(name))[1] = public.current_property_id()::text
    and (public.has_permission('fo.actions') or public.has_permission('today'))
  );

drop policy if exists guest_ids_insert on storage.objects;
create policy guest_ids_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'guest-ids'
    and (storage.foldername(name))[1] = public.current_property_id()::text
    and (public.has_permission('fo.actions') or public.has_permission('today'))
  );

drop policy if exists guest_ids_update on storage.objects;
create policy guest_ids_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'guest-ids'
    and (storage.foldername(name))[1] = public.current_property_id()::text
    and (public.has_permission('fo.actions') or public.has_permission('today'))
  )
  with check (
    bucket_id = 'guest-ids'
    and (storage.foldername(name))[1] = public.current_property_id()::text
    and (public.has_permission('fo.actions') or public.has_permission('today'))
  );

drop policy if exists guest_ids_delete on storage.objects;
create policy guest_ids_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'guest-ids'
    and (storage.foldername(name))[1] = public.current_property_id()::text
    and (public.has_permission('fo.actions') or public.has_permission('today'))
  );
