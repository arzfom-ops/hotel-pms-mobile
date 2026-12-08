-- Release v1.6 — Add-On / Extra Charge Catalog.
-- Apply after 0008 when upgrading an existing database.
--
-- The catalog is a property-scoped price list. It never writes to
-- folio_charges directly: the folio quick-pick copies an item's name,
-- category, price and tax behaviour into a normal charge insert, so the
-- existing posting-date lock and business-date stamp keep working unchanged.

-- ------------------------------------------------------------ addon catalog

create table if not exists public.addon_items (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  name text not null,
  category text not null default 'OTHER',
  unit_price numeric(12, 2) not null default 0 check (unit_price >= 0),
  tax_behavior text not null default 'NETT',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint addon_items_name_unique unique (property_id, name),
  constraint addon_items_category_check
    check (category in ('EXTRA_BED', 'FNB', 'LAUNDRY', 'OTHER')),
  constraint addon_items_tax_behavior_check
    check (tax_behavior in ('NETT', 'FOLLOW_PROPERTY'))
);

create index if not exists addon_items_property_active_idx
  on public.addon_items (property_id, is_active);

drop trigger if exists addon_items_set_updated_at on public.addon_items;
create trigger addon_items_set_updated_at
  before update on public.addon_items
  for each row execute function public.set_updated_at();

alter table public.addon_items enable row level security;

drop policy if exists addon_items_select on public.addon_items;
create policy addon_items_select on public.addon_items
  for select to authenticated
  using (property_id = public.current_property_id());

drop policy if exists addon_items_insert on public.addon_items;
create policy addon_items_insert on public.addon_items
  for insert to authenticated
  with check (
    property_id = public.current_property_id()
    and public.has_permission('settings.manage')
  );

drop policy if exists addon_items_update on public.addon_items;
create policy addon_items_update on public.addon_items
  for update to authenticated
  using (
    property_id = public.current_property_id()
    and public.has_permission('settings.manage')
  )
  with check (
    property_id = public.current_property_id()
    and public.has_permission('settings.manage')
  );

drop policy if exists addon_items_delete on public.addon_items;
create policy addon_items_delete on public.addon_items
  for delete to authenticated
  using (
    property_id = public.current_property_id()
    and public.has_permission('settings.manage')
  );

grant select, insert, update, delete on public.addon_items
  to postgres, anon, authenticated, service_role;

-- --------------------------------------------------------- standard catalog

insert into public.addon_items (property_id, name, category, unit_price, tax_behavior)
select p.id, seed.name, seed.category, seed.unit_price, seed.tax_behavior
  from public.properties p
  cross join (values
    ('Extra Bed', 'EXTRA_BED', 150000::numeric, 'FOLLOW_PROPERTY'),
    ('Late Check-Out', 'OTHER', 150000::numeric, 'FOLLOW_PROPERTY'),
    ('Laundry', 'LAUNDRY', 25000::numeric, 'FOLLOW_PROPERTY'),
    ('Air Mineral', 'FNB', 15000::numeric, 'NETT'),
    ('Minibar', 'FNB', 35000::numeric, 'FOLLOW_PROPERTY')
  ) as seed(name, category, unit_price, tax_behavior)
on conflict (property_id, name) do nothing;
