create table if not exists public.material_price_catalog (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  unit text not null default 'kom',
  unit_price numeric(12,2) not null default 0 check (unit_price >= 0),
  pieces_per_unit numeric(12,3) check (pieces_per_unit > 0),
  note text,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_material_price_catalog_name
  on public.material_price_catalog(name);

alter table public.material_price_catalog enable row level security;

drop policy if exists "material_price_catalog_read_all" on public.material_price_catalog;
create policy "material_price_catalog_read_all"
  on public.material_price_catalog for select
  to authenticated
  using (true);

drop policy if exists "material_price_catalog_write_admin" on public.material_price_catalog;
create policy "material_price_catalog_write_admin"
  on public.material_price_catalog for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

alter table public.cost_sheet_item_estimates
  add column if not exists material_catalog_id uuid references public.material_price_catalog(id) on delete set null,
  add column if not exists material_quantity numeric(12,3) check (material_quantity >= 0);

create index if not exists idx_cost_sheet_item_estimates_material_catalog
  on public.cost_sheet_item_estimates(material_catalog_id);
