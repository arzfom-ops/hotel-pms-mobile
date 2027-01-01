-- Release v1.12.2 — the avatar profile menu in the app header: edit the display
-- name and change the login password. Apply after 0018.
--
--   1. public.update_my_profile(p_full_name text) — writes one display name to
--      the legacy staff row and to every membership of auth.uid(), so the name a
--      guest sees on a document is the same in every branch.
--
-- The login email and the password belong to Supabase Auth. They are changed by
-- the app through supabase.auth.updateUser(), never by this migration.
--
-- Every statement is idempotent so the migration can be re-run safely.

create or replace function public.update_my_profile(p_full_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_full_name text := btrim(coalesce(p_full_name, ''));
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if v_full_name = '' then
    raise exception 'FULL_NAME_REQUIRED';
  end if;

  update public.staff
     set full_name = v_full_name,
         updated_at = now()
   where id = v_uid;

  update public.property_memberships
     set full_name = v_full_name
   where user_id = v_uid;

  return jsonb_build_object('user_id', v_uid, 'full_name', v_full_name);
end;
$$;

revoke all on function public.update_my_profile(text) from public;
grant execute on function public.update_my_profile(text) to authenticated;

notify pgrst, 'reload schema';
