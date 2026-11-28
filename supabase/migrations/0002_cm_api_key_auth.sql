-- Channel manager authentication: `properties.cm_api_key` is the only credential.
-- Apply after 0001 when upgrading an existing database.

create or replace function public.cm_resolve_property(p_key text, p_property_id uuid default null)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.properties where cm_api_key = p_key limit 1;
$$;

create or replace function public.cm_ari(
  p_key text,
  p_from date,
  p_to date,
  p_property_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_property_id uuid := public.cm_resolve_property(p_key, p_property_id);
  v_rows jsonb;
begin
  if v_property_id is null then
    raise exception 'INVALID_API_KEY';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'INVALID_DATE_RANGE';
  end if;

  select coalesce(jsonb_agg(row_to_json(r)::jsonb order by r.stay_date, r.room_type_code), '[]'::jsonb)
    into v_rows
    from (
      select d.date as stay_date,
             rt.code as room_type_code,
             rt.name as room_type_name,
             d.available_count as rooms_available,
             d.rate,
             d.closed,
             d.min_stay
        from public.daily_ari d
        join public.room_types rt on rt.id = d.room_type_id
       where d.property_id = v_property_id
         and d.date between p_from and p_to
    ) r;

  return jsonb_build_object(
    'property_id', v_property_id,
    'from', p_from,
    'to', p_to,
    'days', v_rows
  );
end;
$$;

revoke all on function public.cm_ari(text, date, date, uuid) from public;
grant execute on function public.cm_ari(text, date, date, uuid) to anon, authenticated;
