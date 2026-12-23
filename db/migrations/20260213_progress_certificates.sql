create table if not exists public.progress_certificates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  cost_sheet_id uuid not null references public.cost_sheets(id) on delete cascade,
  name text not null,
  period_from date,
  period_to date,
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id),
  status text not null default 'draft' check (status in ('draft', 'final'))
);

create table if not exists public.progress_certificate_items (
  id uuid primary key default gen_random_uuid(),
  certificate_id uuid not null references public.progress_certificates(id) on delete cascade,
  cost_sheet_item_id uuid not null references public.cost_sheet_items(id) on delete cascade,
  executed_quantity numeric not null check (executed_quantity >= 0),
  unit_price numeric not null check (unit_price >= 0),
  line_total numeric generated always as (executed_quantity * unit_price) stored,
  created_at timestamptz not null default now(),
  unique(certificate_id, cost_sheet_item_id)
);

create index if not exists idx_progress_certificates_project_id
  on public.progress_certificates(project_id);
create index if not exists idx_progress_certificates_cost_sheet_id
  on public.progress_certificates(cost_sheet_id);
create index if not exists idx_progress_certificate_items_certificate_id
  on public.progress_certificate_items(certificate_id);
create index if not exists idx_progress_certificate_items_cost_sheet_item_id
  on public.progress_certificate_items(cost_sheet_item_id);

alter table public.progress_certificates enable row level security;
alter table public.progress_certificate_items enable row level security;

drop policy if exists "progress_certificates_admin_select" on public.progress_certificates;
create policy "progress_certificates_admin_select"
  on public.progress_certificates
  for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "progress_certificates_admin_insert" on public.progress_certificates;
create policy "progress_certificates_admin_insert"
  on public.progress_certificates
  for insert
  to authenticated
  with check (public.is_admin(auth.uid()));

drop policy if exists "progress_certificates_admin_update" on public.progress_certificates;
create policy "progress_certificates_admin_update"
  on public.progress_certificates
  for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "progress_certificates_admin_delete" on public.progress_certificates;
create policy "progress_certificates_admin_delete"
  on public.progress_certificates
  for delete
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "progress_certificate_items_admin_select" on public.progress_certificate_items;
create policy "progress_certificate_items_admin_select"
  on public.progress_certificate_items
  for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "progress_certificate_items_admin_insert" on public.progress_certificate_items;
create policy "progress_certificate_items_admin_insert"
  on public.progress_certificate_items
  for insert
  to authenticated
  with check (public.is_admin(auth.uid()));

drop policy if exists "progress_certificate_items_admin_update" on public.progress_certificate_items;
create policy "progress_certificate_items_admin_update"
  on public.progress_certificate_items
  for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "progress_certificate_items_admin_delete" on public.progress_certificate_items;
create policy "progress_certificate_items_admin_delete"
  on public.progress_certificate_items
  for delete
  to authenticated
  using (public.is_admin(auth.uid()));
