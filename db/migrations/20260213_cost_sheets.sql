create table if not exists public.cost_sheets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  notes text,
  status text not null default 'draft' check (status in ('draft', 'final')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.cost_sheet_items (
  id uuid primary key default gen_random_uuid(),
  cost_sheet_id uuid not null references public.cost_sheets(id) on delete cascade,
  position int not null,
  code text,
  description text not null,
  unit text not null,
  quantity numeric not null check (quantity >= 0),
  unit_price numeric not null check (unit_price >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_cost_sheets_project_id on public.cost_sheets(project_id);
create index if not exists idx_cost_sheet_items_cost_sheet_id on public.cost_sheet_items(cost_sheet_id);
create index if not exists idx_cost_sheet_items_cost_sheet_id_position
  on public.cost_sheet_items(cost_sheet_id, position);

alter table public.cost_sheets enable row level security;
alter table public.cost_sheet_items enable row level security;

drop policy if exists "cost_sheets_admin_select" on public.cost_sheets;
create policy "cost_sheets_admin_select"
  on public.cost_sheets
  for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "cost_sheets_admin_insert" on public.cost_sheets;
create policy "cost_sheets_admin_insert"
  on public.cost_sheets
  for insert
  to authenticated
  with check (public.is_admin(auth.uid()));

drop policy if exists "cost_sheets_admin_update" on public.cost_sheets;
create policy "cost_sheets_admin_update"
  on public.cost_sheets
  for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "cost_sheets_admin_delete" on public.cost_sheets;
create policy "cost_sheets_admin_delete"
  on public.cost_sheets
  for delete
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "cost_sheet_items_admin_select" on public.cost_sheet_items;
create policy "cost_sheet_items_admin_select"
  on public.cost_sheet_items
  for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "cost_sheet_items_admin_insert" on public.cost_sheet_items;
create policy "cost_sheet_items_admin_insert"
  on public.cost_sheet_items
  for insert
  to authenticated
  with check (public.is_admin(auth.uid()));

drop policy if exists "cost_sheet_items_admin_update" on public.cost_sheet_items;
create policy "cost_sheet_items_admin_update"
  on public.cost_sheet_items
  for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "cost_sheet_items_admin_delete" on public.cost_sheet_items;
create policy "cost_sheet_items_admin_delete"
  on public.cost_sheet_items
  for delete
  to authenticated
  using (public.is_admin(auth.uid()));
