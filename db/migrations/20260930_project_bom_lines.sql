create table if not exists public.project_bom_lines (
  id uuid primary key default gen_random_uuid(),
  cost_sheet_id uuid not null references public.cost_sheets(id) on delete cascade,
  cost_sheet_item_id uuid references public.cost_sheet_items(id) on delete cascade,
  position integer not null,
  material_name text not null,
  material_catalog_id uuid references public.material_price_catalog(id) on delete set null,
  quantity numeric(14,3),
  unit text,
  unit_price numeric(12,2),
  estimated_cost numeric(12,2),
  status text not null default 'needs_confirmation'
    check (status in ('priced', 'needs_quantity', 'needs_product', 'reuse', 'service')),
  source_url text,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cost_sheet_id, position)
);

create index if not exists idx_project_bom_lines_sheet
  on public.project_bom_lines(cost_sheet_id, position);

alter table public.project_bom_lines enable row level security;

create policy "project_bom_lines_admin_select"
  on public.project_bom_lines for select to authenticated
  using (public.is_admin(auth.uid()));
create policy "project_bom_lines_admin_insert"
  on public.project_bom_lines for insert to authenticated
  with check (public.is_admin(auth.uid()));
create policy "project_bom_lines_admin_update"
  on public.project_bom_lines for update to authenticated
  using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create policy "project_bom_lines_admin_delete"
  on public.project_bom_lines for delete to authenticated
  using (public.is_admin(auth.uid()));
