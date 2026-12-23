alter table public.projects
  add column if not exists contract_value numeric(12,2) not null default 0
  check (contract_value >= 0);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  progress_certificate_id uuid references public.progress_certificates(id) on delete set null,
  invoice_no text not null,
  issue_date date not null default current_date,
  due_date date,
  amount numeric(12,2) not null check (amount >= 0),
  status text not null default 'draft' check (status in ('draft', 'issued', 'paid', 'cancelled')),
  note text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique(progress_certificate_id),
  unique(invoice_no)
);

create index if not exists idx_invoices_project_id on public.invoices(project_id);
create index if not exists idx_invoices_status on public.invoices(status);
create index if not exists idx_invoices_due_date on public.invoices(due_date);

create table if not exists public.project_change_orders (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  description text,
  amount numeric(12,2) not null default 0 check (amount >= 0),
  status text not null default 'proposed' check (status in ('proposed', 'approved', 'rejected')),
  effective_date date,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_project_change_orders_project_id on public.project_change_orders(project_id);
create index if not exists idx_project_change_orders_status on public.project_change_orders(status);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entity text not null,
  entity_id uuid,
  action text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);
create index if not exists idx_audit_logs_entity on public.audit_logs(entity, entity_id);
create index if not exists idx_audit_logs_user_id on public.audit_logs(user_id);

alter table public.invoices enable row level security;
alter table public.project_change_orders enable row level security;
alter table public.audit_logs enable row level security;

drop policy if exists "invoices_admin_select" on public.invoices;
create policy "invoices_admin_select"
  on public.invoices for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "invoices_admin_insert" on public.invoices;
create policy "invoices_admin_insert"
  on public.invoices for insert
  to authenticated
  with check (public.is_admin(auth.uid()));

drop policy if exists "invoices_admin_update" on public.invoices;
create policy "invoices_admin_update"
  on public.invoices for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "invoices_admin_delete" on public.invoices;
create policy "invoices_admin_delete"
  on public.invoices for delete
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "project_change_orders_admin_select" on public.project_change_orders;
create policy "project_change_orders_admin_select"
  on public.project_change_orders for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "project_change_orders_admin_insert" on public.project_change_orders;
create policy "project_change_orders_admin_insert"
  on public.project_change_orders for insert
  to authenticated
  with check (public.is_admin(auth.uid()));

drop policy if exists "project_change_orders_admin_update" on public.project_change_orders;
create policy "project_change_orders_admin_update"
  on public.project_change_orders for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "project_change_orders_admin_delete" on public.project_change_orders;
create policy "project_change_orders_admin_delete"
  on public.project_change_orders for delete
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "audit_logs_admin_select" on public.audit_logs;
create policy "audit_logs_admin_select"
  on public.audit_logs for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "audit_logs_insert_authenticated" on public.audit_logs;
create policy "audit_logs_insert_authenticated"
  on public.audit_logs for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "audit_logs_admin_update" on public.audit_logs;
create policy "audit_logs_admin_update"
  on public.audit_logs for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "audit_logs_admin_delete" on public.audit_logs;
create policy "audit_logs_admin_delete"
  on public.audit_logs for delete
  to authenticated
  using (public.is_admin(auth.uid()));
