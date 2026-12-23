create table if not exists public.cost_sheet_item_estimates (
  id uuid primary key default gen_random_uuid(),
  cost_sheet_item_id uuid not null references public.cost_sheet_items(id) on delete cascade,
  material_cost numeric(12,2) not null default 0 check (material_cost >= 0),
  labor_cost numeric(12,2) not null default 0 check (labor_cost >= 0),
  note text,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(cost_sheet_item_id)
);

create index if not exists idx_cost_sheet_item_estimates_item_id
  on public.cost_sheet_item_estimates(cost_sheet_item_id);

alter table public.cost_sheet_item_estimates enable row level security;

drop policy if exists "cost_sheet_item_estimates_admin_select" on public.cost_sheet_item_estimates;
create policy "cost_sheet_item_estimates_admin_select"
  on public.cost_sheet_item_estimates for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "cost_sheet_item_estimates_admin_insert" on public.cost_sheet_item_estimates;
create policy "cost_sheet_item_estimates_admin_insert"
  on public.cost_sheet_item_estimates for insert
  to authenticated
  with check (public.is_admin(auth.uid()));

drop policy if exists "cost_sheet_item_estimates_admin_update" on public.cost_sheet_item_estimates;
create policy "cost_sheet_item_estimates_admin_update"
  on public.cost_sheet_item_estimates for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "cost_sheet_item_estimates_admin_delete" on public.cost_sheet_item_estimates;
create policy "cost_sheet_item_estimates_admin_delete"
  on public.cost_sheet_item_estimates for delete
  to authenticated
  using (public.is_admin(auth.uid()));
