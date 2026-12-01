-- Release v1.1.x — Meal Plan (Set Meal Plan & VHP Inclusive Split).
-- Apply after 0003 when upgrading an existing database.
--
-- breakfast_rate_per_pax is NETT: the amount already includes PB1 and service
-- charge. It is only used to split the inclusive package revenue for reports;
-- the guest total (reservations.total_amount) never changes.

-- ------------------------------------------------------------- meal plans

create table if not exists public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  code text not null,
  name text not null,
  includes_breakfast boolean not null default false,
  breakfast_rate_per_pax numeric(12, 2) not null default 0 check (breakfast_rate_per_pax >= 0),
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (property_id, code)
);

-- Exactly one default meal plan per property.
create unique index if not exists meal_plans_single_default_idx
  on public.meal_plans (property_id)
  where is_default;

create index if not exists meal_plans_property_active_idx
  on public.meal_plans (property_id, is_active);

drop trigger if exists meal_plans_set_updated_at on public.meal_plans;
create trigger meal_plans_set_updated_at
  before update on public.meal_plans
  for each row execute function public.set_updated_at();

alter table public.meal_plans enable row level security;

drop policy if exists meal_plans_select on public.meal_plans;
create policy meal_plans_select on public.meal_plans
  for select to authenticated using (property_id = public.current_property_id());

drop policy if exists meal_plans_write on public.meal_plans;
create policy meal_plans_write on public.meal_plans
  for all to authenticated
  using (property_id = public.current_property_id() and public.has_permission('settings.manage'))
  with check (property_id = public.current_property_id() and public.has_permission('settings.manage'));

-- ------------------------------------------------------- default seed data

insert into public.meal_plans
  (property_id, code, name, includes_breakfast, breakfast_rate_per_pax, is_default, is_active)
select p.id, 'RO', 'Room Only', false, 0,
       not exists (select 1 from public.meal_plans m where m.property_id = p.id and m.is_default),
       true
  from public.properties p
on conflict (property_id, code) do nothing;

insert into public.meal_plans
  (property_id, code, name, includes_breakfast, breakfast_rate_per_pax, is_default, is_active)
select p.id, 'RB', 'Room Breakfast', true, 35000, false, true
  from public.properties p
on conflict (property_id, code) do nothing;

-- ------------------------------------------- reservation snapshot columns

alter table public.reservations
  add column if not exists meal_plan_id uuid references public.meal_plans (id) on delete set null,
  add column if not exists meal_plan_code text not null default 'RO',
  add column if not exists breakfast_pax integer not null default 0 check (breakfast_pax >= 0),
  add column if not exists breakfast_rate_per_pax numeric(12, 2) not null default 0 check (breakfast_rate_per_pax >= 0),
  add column if not exists breakfast_allocation numeric(12, 2) not null default 0 check (breakfast_allocation >= 0);

update public.reservations r
   set meal_plan_id = m.id
  from public.meal_plans m
 where m.property_id = r.property_id
   and m.code = r.meal_plan_code
   and r.meal_plan_id is null;

create index if not exists reservations_breakfast_idx
  on public.reservations (property_id, status, breakfast_pax)
  where breakfast_pax > 0;

-- ------------------------------------------------------ onboarding default

create or replace function public.bootstrap_property(
  p_name text,
  p_full_name text default null,
  p_email text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_property_id uuid;
  v_owner_role_id uuid;
  v_full_name text;
  v_email text;
  v_owner_permissions jsonb := '[
    "today","rooms","finance","reports","settings",
    "fo.actions","hk.actions","finance.verify","settings.manage","reports.export"
  ]'::jsonb;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select property_id into v_property_id from public.staff where id = v_uid limit 1;
  if v_property_id is not null then
    return jsonb_build_object('property_id', v_property_id, 'created', false);
  end if;

  if coalesce(trim(p_name), '') = '' then
    raise exception 'PROPERTY_NAME_REQUIRED';
  end if;

  insert into public.properties (name) values (trim(p_name)) returning id into v_property_id;

  insert into public.meal_plans
    (property_id, code, name, includes_breakfast, breakfast_rate_per_pax, is_default, is_active)
  values
    (v_property_id, 'RO', 'Room Only', false, 0, true, true),
    (v_property_id, 'RB', 'Room Breakfast', true, 35000, false, true);

  insert into public.roles (property_id, name, description, is_system_owner, permissions)
  values (v_property_id, 'Owner',
          'Full access to every module. System role, cannot be deleted.',
          true, v_owner_permissions)
  returning id into v_owner_role_id;

  insert into public.roles (property_id, name, description, permissions) values
    (v_property_id, 'Front Office',
     'Arrivals, departures, walk-in bookings and folio cashiering.',
     '["today","rooms","finance","reports","fo.actions","reports.export"]'::jsonb),
    (v_property_id, 'Housekeeping',
     'Room cleaning, OOO reporting and housekeeping history.',
     '["today","rooms","hk.actions"]'::jsonb),
    (v_property_id, 'Finance',
     'Shift handover verification, OTA receivables and financial reports.',
     '["finance","reports","finance.verify","reports.export"]'::jsonb);

  select coalesce(nullif(trim(coalesce(p_full_name, '')), ''), split_part(coalesce(u.email, 'owner@hotel.local'), '@', 1)),
         coalesce(nullif(trim(coalesce(p_email, '')), ''), u.email, '')
    into v_full_name, v_email
    from auth.users u
   where u.id = v_uid;

  v_full_name := coalesce(nullif(trim(v_full_name), ''), 'Owner');
  v_email := coalesce(v_email, '');

  insert into public.staff (id, property_id, role_id, full_name, email)
  values (v_uid, v_property_id, v_owner_role_id, v_full_name, v_email);

  return jsonb_build_object('property_id', v_property_id, 'created', true);
end;
$$;

revoke all on function public.bootstrap_property(text, text, text) from public;
grant execute on function public.bootstrap_property(text, text, text) to authenticated;
