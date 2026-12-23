create table if not exists public.asset_items (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('vehicles', 'tools', 'materials', 'equipment')),
  project_id uuid references public.projects(id) on delete set null,
  name text not null,
  unit text not null default 'kom',
  quantity numeric(12,2) not null default 1 check (quantity >= 0),
  unit_price numeric(12,2) not null default 0 check (unit_price >= 0),
  status text not null default 'active' check (status in ('active', 'inactive', 'sold', 'damaged')),
  purchase_date date,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_asset_items_category on public.asset_items(category);
create index if not exists idx_asset_items_project_id on public.asset_items(project_id);

alter table public.asset_items enable row level security;

drop policy if exists "asset_items_read_all" on public.asset_items;
create policy "asset_items_read_all"
  on public.asset_items for select
  to authenticated
  using (true);

drop policy if exists "asset_items_write_admin" on public.asset_items;
create policy "asset_items_write_admin"
  on public.asset_items for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));
