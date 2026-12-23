-- Gradion: run on a new Supabase project.
BEGIN;

-- db/schema.sql
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  role text not null default 'radnik' check (role in ('admin', 'voditelj', 'radnik')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_profiles_is_active on public.profiles(is_active);

create table if not exists public.app_settings (
  id boolean primary key default true check (id),
  app_name text not null default 'Gradion',
  company_name text not null default 'Gradion',
  company_address text,
  company_oib text,
  default_currency text not null default 'EUR',
  amount_format text not null default 'hr' check (amount_format in ('hr', 'us')),
  feature_toggles jsonb not null default '{}'::jsonb,
  invoice_prefix text not null default 'INV',
  reminder_enabled boolean not null default true,
  reminder_upcoming_days int not null default 3 check (reminder_upcoming_days between 1 and 30),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into public.app_settings (id)
values (true)
on conflict (id) do nothing;

create table if not exists public.member_permissions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  dashboard boolean not null default true,
  notifications boolean not null default true,
  search boolean not null default true,
  projects boolean not null default true,
  quick_entry boolean not null default true,
  cost_sheets boolean not null default false,
  situations boolean not null default false,
  change_orders boolean not null default false,
  alerts boolean not null default false,
  audit boolean not null default false,
  expenses boolean not null default true,
  income boolean not null default true,
  workers boolean not null default true,
  work_logs boolean not null default true,
  ai boolean not null default false,
  accounting_export boolean not null default false,
  receipts boolean not null default false,
  export boolean not null default true,
  settings boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, role)
  values (new.id, new.email, 'radnik')
  on conflict (id) do nothing;

  insert into public.member_permissions (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.is_admin(uid uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p where p.id = uid and p.role in ('admin', 'voditelj')
  );
$$;

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  client text,
  start_date date not null,
  status text not null default 'aktivan' check (status in ('aktivan', 'zavrsen')),
  contract_value numeric(12,2) not null default 0 check (contract_value >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.workers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  hourly_rate numeric(12,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.project_workers (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  worker_id uuid not null references public.workers(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(project_id, worker_id)
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  scope text not null default 'project' check (scope in ('project', 'overhead')),
  amount numeric(12,2) not null check (amount > 0),
  category text not null,
  description text,
  image_url text,
  material_catalog_id uuid,
  material_quantity numeric(12,3) check (material_quantity >= 0),
  date date not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (
    (scope = 'project' and project_id is not null)
    or (scope = 'overhead' and project_id is null)
  )
);

create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.income (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  date date not null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.work_logs (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  hours numeric(8,2) not null check (hours > 0),
  start_time time,
  end_time time,
  date date not null,
  note text,
  created_at timestamptz not null default now(),
  constraint work_logs_time_range_check check (
    (start_time is null and end_time is null)
    or (start_time is not null and end_time is not null
      and start_time <> end_time
      and extract(second from start_time) = 0
      and extract(second from end_time) = 0
      and start_time < time '24:00' and end_time < time '24:00'
      and hours = round((extract(epoch from (end_time - start_time))
        + case when end_time < start_time then 86400 else 0 end) / 3600, 2))
  )
);

alter table public.work_logs
  add column if not exists note text;

alter table public.work_logs
  add column if not exists start_time time,
  add column if not exists end_time time;

create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price numeric(12,2) not null default 0,
  quantity numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.material_logs (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  quantity numeric(12,2) not null check (quantity > 0),
  date date not null,
  created_at timestamptz not null default now()
);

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
  item_type text not null default 'item' check (item_type in ('category', 'section', 'item', 'subitem')),
  parent_item_id uuid references public.cost_sheet_items(id) on delete cascade,
  sub_label text,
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
create index if not exists idx_cost_sheet_items_parent_item_id on public.cost_sheet_items(parent_item_id);

create table if not exists public.ai_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  question text not null,
  time_range jsonb not null,
  dataset_snapshot jsonb not null,
  response jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_logs_created_at on public.ai_logs(created_at desc);
create index if not exists idx_ai_logs_user_id on public.ai_logs(user_id);

create table if not exists public.progress_certificates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  cost_sheet_id uuid not null references public.cost_sheets(id) on delete cascade,
  name text not null,
  period_from date,
  period_to date,
  collected_to_date_cents bigint not null default 0,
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

create table if not exists public.legacy_situation_archives (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  total_net_cents bigint not null default 0 check (total_net_cents >= 0),
  paid_to_date_net_cents bigint not null default 0 check (paid_to_date_net_cents >= 0),
  pdf_url text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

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

create index if not exists idx_progress_certificates_project_id
  on public.progress_certificates(project_id);
create index if not exists idx_progress_certificates_cost_sheet_id
  on public.progress_certificates(cost_sheet_id);
create index if not exists idx_progress_certificate_items_certificate_id
  on public.progress_certificate_items(certificate_id);
create index if not exists idx_progress_certificate_items_cost_sheet_item_id
  on public.progress_certificate_items(cost_sheet_item_id);
create index if not exists idx_legacy_situations_project_created
  on public.legacy_situation_archives(project_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.app_settings enable row level security;
alter table public.member_permissions enable row level security;
alter table public.projects enable row level security;
alter table public.workers enable row level security;
alter table public.project_workers enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_categories enable row level security;
alter table public.income enable row level security;
alter table public.work_logs enable row level security;
alter table public.materials enable row level security;
alter table public.material_logs enable row level security;
alter table public.asset_items enable row level security;
alter table public.cost_sheets enable row level security;
alter table public.cost_sheet_items enable row level security;
alter table public.ai_logs enable row level security;
alter table public.progress_certificates enable row level security;
alter table public.progress_certificate_items enable row level security;
alter table public.legacy_situation_archives enable row level security;
alter table public.invoices enable row level security;
alter table public.project_change_orders enable row level security;
alter table public.audit_logs enable row level security;

drop policy if exists "profiles_select_self_or_admin" on public.profiles;
create policy "profiles_select_self_or_admin"
  on public.profiles for select
  to authenticated
  using (id = auth.uid() or public.is_admin(auth.uid()));

drop policy if exists "app_settings_read_public" on public.app_settings;
create policy "app_settings_read_public"
  on public.app_settings for select
  to anon, authenticated
  using (true);

drop policy if exists "app_settings_admin_insert" on public.app_settings;
create policy "app_settings_admin_insert"
  on public.app_settings for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  );

drop policy if exists "app_settings_admin_update" on public.app_settings;
create policy "app_settings_admin_update"
  on public.app_settings for update
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  )
  with check (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  );

drop policy if exists "member_permissions_select_own_or_admin" on public.member_permissions;
create policy "member_permissions_select_own_or_admin"
  on public.member_permissions for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  );

drop policy if exists "member_permissions_admin_insert" on public.member_permissions;
create policy "member_permissions_admin_insert"
  on public.member_permissions for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  );

drop policy if exists "member_permissions_admin_update" on public.member_permissions;
create policy "member_permissions_admin_update"
  on public.member_permissions for update
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  )
  with check (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  );

drop policy if exists "member_permissions_admin_delete" on public.member_permissions;
create policy "member_permissions_admin_delete"
  on public.member_permissions for delete
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  );

drop policy if exists "profiles_update_self_or_admin" on public.profiles;
create policy "profiles_update_self_or_admin"
  on public.profiles for update
  to authenticated
  using (id = auth.uid() or public.is_admin(auth.uid()))
  with check (id = auth.uid() or public.is_admin(auth.uid()));

drop policy if exists "projects_read_all" on public.projects;
create policy "projects_read_all"
  on public.projects for select
  to authenticated
  using (true);

drop policy if exists "projects_write_admin" on public.projects;
create policy "projects_write_admin"
  on public.projects for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "workers_read_all" on public.workers;
create policy "workers_read_all"
  on public.workers for select
  to authenticated
  using (true);

drop policy if exists "workers_write_admin" on public.workers;
create policy "workers_write_admin"
  on public.workers for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "project_workers_read_all" on public.project_workers;
create policy "project_workers_read_all"
  on public.project_workers for select
  to authenticated
  using (true);

drop policy if exists "project_workers_write_admin" on public.project_workers;
create policy "project_workers_write_admin"
  on public.project_workers for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "expenses_read_all" on public.expenses;
create policy "expenses_read_all"
  on public.expenses for select
  to authenticated
  using (true);

drop policy if exists "expenses_insert_authenticated" on public.expenses;
create policy "expenses_insert_authenticated"
  on public.expenses for insert
  to authenticated
  with check (created_by = auth.uid());

drop policy if exists "expenses_update_admin" on public.expenses;
create policy "expenses_update_admin"
  on public.expenses for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "expenses_delete_admin" on public.expenses;
create policy "expenses_delete_admin"
  on public.expenses for delete
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "expense_categories_read_all" on public.expense_categories;
create policy "expense_categories_read_all"
  on public.expense_categories for select
  to authenticated
  using (true);

drop policy if exists "expense_categories_write_admin" on public.expense_categories;
create policy "expense_categories_write_admin"
  on public.expense_categories for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "income_read_all" on public.income;
create policy "income_read_all"
  on public.income for select
  to authenticated
  using (true);

drop policy if exists "income_write_admin" on public.income;
create policy "income_write_admin"
  on public.income for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "work_logs_read_all" on public.work_logs;
drop policy if exists "work_logs_read_admin" on public.work_logs;
create policy "work_logs_read_admin"
  on public.work_logs for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "work_logs_write_all_auth" on public.work_logs;
drop policy if exists "work_logs_write_admin" on public.work_logs;
create policy "work_logs_write_admin"
  on public.work_logs for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "work_logs_read_own_worker" on public.work_logs;
create policy "work_logs_read_own_worker"
  on public.work_logs for select
  to authenticated
  using (
    exists (
      select 1
      from public.workers w
      where w.id = public.work_logs.worker_id
        and w.id = auth.uid()
    )
  );

drop policy if exists "materials_read_all" on public.materials;
create policy "materials_read_all"
  on public.materials for select
  to authenticated
  using (true);

drop policy if exists "materials_write_admin" on public.materials;
create policy "materials_write_admin"
  on public.materials for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "material_logs_read_all" on public.material_logs;
create policy "material_logs_read_all"
  on public.material_logs for select
  to authenticated
  using (true);

drop policy if exists "material_logs_write_admin" on public.material_logs;
create policy "material_logs_write_admin"
  on public.material_logs for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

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

drop policy if exists "ai_logs_admin_select" on public.ai_logs;
create policy "ai_logs_admin_select"
  on public.ai_logs for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "ai_logs_admin_insert" on public.ai_logs;
create policy "ai_logs_admin_insert"
  on public.ai_logs for insert
  to authenticated
  with check (public.is_admin(auth.uid()) and user_id = auth.uid());

drop policy if exists "ai_logs_admin_update" on public.ai_logs;
create policy "ai_logs_admin_update"
  on public.ai_logs for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "ai_logs_admin_delete" on public.ai_logs;
create policy "ai_logs_admin_delete"
  on public.ai_logs for delete
  to authenticated
  using (public.is_admin(auth.uid()));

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

drop policy if exists "legacy_situations_admin_select" on public.legacy_situation_archives;
create policy "legacy_situations_admin_select"
  on public.legacy_situation_archives
  for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "legacy_situations_admin_insert" on public.legacy_situation_archives;
create policy "legacy_situations_admin_insert"
  on public.legacy_situation_archives
  for insert
  to authenticated
  with check (public.is_admin(auth.uid()) and created_by = auth.uid());

drop policy if exists "legacy_situations_admin_delete" on public.legacy_situation_archives;
create policy "legacy_situations_admin_delete"
  on public.legacy_situation_archives
  for delete
  to authenticated
  using (public.is_admin(auth.uid()));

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

insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', true)
on conflict (id) do nothing;

drop policy if exists "receipt_read_public" on storage.objects;
create policy "receipt_read_public"
  on storage.objects for select
  to public
  using (bucket_id = 'receipts');

drop policy if exists "receipt_insert_authenticated" on storage.objects;
create policy "receipt_insert_authenticated"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "receipt_update_owner" on storage.objects;
create policy "receipt_update_owner"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "receipt_delete_owner_or_admin" on storage.objects;
create policy "receipt_delete_owner_or_admin"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'receipts' and
    (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin(auth.uid())
    )
  );


-- Worker settlement: see supabase/migrations/20261007084934_worker_settlements.sql
-- Agreed remuneration and dated payments, separate from payroll estimates/expenses.
alter table public.workers
  add column if not exists pay_basis text not null default 'hourly' check (pay_basis in ('hourly','daily')),
  add column if not exists daily_rate numeric(12,2) not null default 0 check (daily_rate >= 0),
  add column if not exists daily_mode text not null default 'full' check (daily_mode in ('full','proportional')),
  add column if not exists daily_hours numeric(5,2) not null default 8 check (daily_hours > 0 and daily_hours <= 24),
  add column if not exists pay_effective_from date not null default '1900-01-01';

create table if not exists public.worker_pay_rates (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers(id),
  effective_from date not null,
  pay_basis text not null check (pay_basis in ('hourly','daily')),
  rate numeric(12,2) not null check (rate >= 0),
  daily_mode text not null default 'full' check (daily_mode in ('full','proportional')),
  daily_hours numeric(5,2) not null default 8 check (daily_hours > 0 and daily_hours <= 24),
  created_at timestamptz not null default now(),
  unique(worker_id,effective_from)
);
insert into public.worker_pay_rates(worker_id,effective_from,pay_basis,rate)
select id,'1900-01-01',pay_basis,case when pay_basis='daily' then daily_rate else greatest(hourly_rate,0) end from public.workers on conflict (worker_id,effective_from) do nothing;

create table if not exists public.worker_payments (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers(id),
  payment_date date not null,
  amount numeric(12,2) not null check (amount > 0),
  kind text not null default 'payment' check (kind in ('payment','advance')),
  note text not null default '' check (length(note) <= 500),
  request_id text not null unique default gen_random_uuid()::text,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles(id),
  cancellation_reason text,
  check ((cancelled_at is null and cancelled_by is null and cancellation_reason is null)
    or (cancelled_at is not null and cancelled_by is not null and length(trim(cancellation_reason)) between 1 and 500))
);
create index if not exists worker_payments_worker_date_idx on public.worker_payments(worker_id,payment_date,id);

alter table public.worker_pay_rates enable row level security;
alter table public.worker_payments enable row level security;
drop policy if exists worker_pay_rates_manager on public.worker_pay_rates;
create policy worker_pay_rates_manager on public.worker_pay_rates for all to authenticated
using (public.is_admin((select auth.uid()))) with check (public.is_admin((select auth.uid())));
drop policy if exists worker_payments_manager_read on public.worker_payments;
create policy worker_payments_manager_read on public.worker_payments for select to authenticated
using (public.is_admin((select auth.uid())));
drop policy if exists worker_payments_manager_insert on public.worker_payments;
create policy worker_payments_manager_insert on public.worker_payments for insert to authenticated
with check (public.is_admin((select auth.uid())) and created_by = (select auth.uid()) and cancelled_at is null);
drop policy if exists worker_payments_manager_cancel on public.worker_payments;
create policy worker_payments_manager_cancel on public.worker_payments for update to authenticated
using (public.is_admin((select auth.uid())))
with check (public.is_admin((select auth.uid())) and cancelled_by = (select auth.uid()));
grant select,insert,update on public.worker_pay_rates,public.worker_payments to authenticated;
revoke all on public.worker_pay_rates,public.worker_payments from anon;

create or replace function public.record_worker_pay_rate() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if TG_OP = 'INSERT' then
    -- Initial terms cover any backdated work entered for a newly created worker.
    insert into public.worker_pay_rates(worker_id,effective_from,pay_basis,rate,daily_mode,daily_hours)
    values (NEW.id,'1900-01-01',NEW.pay_basis,
      case when NEW.pay_basis='daily' then NEW.daily_rate else NEW.hourly_rate end,NEW.daily_mode,NEW.daily_hours);
  elsif (NEW.pay_basis,NEW.hourly_rate,NEW.daily_rate,NEW.daily_mode,NEW.daily_hours,NEW.pay_effective_from)
      is distinct from (OLD.pay_basis,OLD.hourly_rate,OLD.daily_rate,OLD.daily_mode,OLD.daily_hours,OLD.pay_effective_from) then
    if NEW.pay_effective_from = OLD.pay_effective_from then
      NEW.pay_effective_from := (now() at time zone 'Europe/Zagreb')::date;
    end if;
    insert into public.worker_pay_rates(worker_id,effective_from,pay_basis,rate,daily_mode,daily_hours)
    values (NEW.id,NEW.pay_effective_from,NEW.pay_basis,
      case when NEW.pay_basis='daily' then NEW.daily_rate else NEW.hourly_rate end,NEW.daily_mode,NEW.daily_hours)
    on conflict (worker_id,effective_from) do update set pay_basis=excluded.pay_basis,rate=excluded.rate,
      daily_mode=excluded.daily_mode,daily_hours=excluded.daily_hours;
  end if;
  return NEW;
end;
$$;
drop trigger if exists workers_record_initial_pay_rate on public.workers;
create trigger workers_record_initial_pay_rate after insert on public.workers
for each row execute function public.record_worker_pay_rate();
drop trigger if exists workers_record_pay_rate on public.workers;
create trigger workers_record_pay_rate before update on public.workers
for each row execute function public.record_worker_pay_rate();

create or replace function public.guard_worker_payment_update() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if OLD.cancelled_at is not null or NEW.cancelled_at is null
    or (NEW.id,NEW.worker_id,NEW.payment_date,NEW.amount,NEW.kind,NEW.note,NEW.request_id,NEW.created_by,NEW.created_at)
       is distinct from (OLD.id,OLD.worker_id,OLD.payment_date,OLD.amount,OLD.kind,OLD.note,OLD.request_id,OLD.created_by,OLD.created_at) then
    raise exception 'Cancel the original payment with a reason before recording a corrected payment.';
  end if;
  return NEW;
end;
$$;
drop trigger if exists worker_payments_guard_update on public.worker_payments;
create trigger worker_payments_guard_update before update on public.worker_payments
for each row execute function public.guard_worker_payment_update();
revoke all on function public.record_worker_pay_rate(),public.guard_worker_payment_update() from public,anon;
grant execute on function public.record_worker_pay_rate(),public.guard_worker_payment_update() to authenticated;

-- Financial access also requires an active profile, including direct Data API calls.
alter policy worker_pay_rates_manager on public.worker_pay_rates
using (public.is_admin((select auth.uid())) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active))
with check (public.is_admin((select auth.uid())) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active));
alter policy worker_payments_manager_read on public.worker_payments
using (public.is_admin((select auth.uid())) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active));
alter policy worker_payments_manager_insert on public.worker_payments
with check (public.is_admin((select auth.uid())) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active)
  and created_by=(select auth.uid()) and cancelled_at is null);
alter policy worker_payments_manager_cancel on public.worker_payments
using (public.is_admin((select auth.uid())) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active))
with check (public.is_admin((select auth.uid())) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active)
  and cancelled_by=(select auth.uid()));

-- db/migrations/20260212_work_logs_labor_profit.sql
-- Ensure work_logs has required columns
alter table if exists public.work_logs
  add column if not exists worker_id uuid references public.workers(id) on delete cascade,
  add column if not exists project_id uuid references public.projects(id) on delete cascade,
  add column if not exists date date,
  add column if not exists hours numeric(8,2),
  add column if not exists note text;

-- Tighten work_logs policies:
-- admin can read/write all
-- workers can optionally read only own logs

drop policy if exists "work_logs_read_all" on public.work_logs;
drop policy if exists "work_logs_write_all_auth" on public.work_logs;
drop policy if exists "work_logs_read_admin" on public.work_logs;
drop policy if exists "work_logs_write_admin" on public.work_logs;
drop policy if exists "work_logs_read_own_worker" on public.work_logs;

create policy "work_logs_read_admin"
  on public.work_logs for select
  to authenticated
  using (public.is_admin(auth.uid()));

create policy "work_logs_write_admin"
  on public.work_logs for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create policy "work_logs_read_own_worker"
  on public.work_logs for select
  to authenticated
  using (
    exists (
      select 1
      from public.workers w
      where w.id = public.work_logs.worker_id
        and w.id = auth.uid()
    )
  );

-- db/migrations/20260213_ai_logs.sql
create table if not exists public.ai_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  question text not null,
  time_range jsonb not null,
  dataset_snapshot jsonb not null,
  response jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_logs_created_at on public.ai_logs(created_at desc);
create index if not exists idx_ai_logs_user_id on public.ai_logs(user_id);

alter table public.ai_logs enable row level security;

drop policy if exists "ai_logs_admin_select" on public.ai_logs;
create policy "ai_logs_admin_select"
  on public.ai_logs for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "ai_logs_admin_insert" on public.ai_logs;
create policy "ai_logs_admin_insert"
  on public.ai_logs for insert
  to authenticated
  with check (public.is_admin(auth.uid()) and user_id = auth.uid());

drop policy if exists "ai_logs_admin_update" on public.ai_logs;
create policy "ai_logs_admin_update"
  on public.ai_logs for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "ai_logs_admin_delete" on public.ai_logs;
create policy "ai_logs_admin_delete"
  on public.ai_logs for delete
  to authenticated
  using (public.is_admin(auth.uid()));

-- db/migrations/20260213_cost_sheet_item_hierarchy.sql
alter table public.cost_sheet_items
  add column if not exists item_type text not null default 'item'
    check (item_type in ('category', 'item', 'subitem'));

alter table public.cost_sheet_items
  add column if not exists parent_item_id uuid references public.cost_sheet_items(id) on delete cascade;

alter table public.cost_sheet_items
  add column if not exists sub_label text;

create index if not exists idx_cost_sheet_items_parent_item_id
  on public.cost_sheet_items(parent_item_id);

-- db/migrations/20260213_cost_sheet_item_section_type.sql
alter table public.cost_sheet_items
  drop constraint if exists cost_sheet_items_item_type_check;

alter table public.cost_sheet_items
  add constraint cost_sheet_items_item_type_check
  check (item_type in ('category', 'section', 'item', 'subitem'));

-- db/migrations/20260213_cost_sheets.sql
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

-- db/migrations/20260213_expenses_category_free_text.sql
do $$
declare
  c_name text;
begin
  select conname
  into c_name
  from pg_constraint
  where conrelid = 'public.expenses'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%category%'
  limit 1;

  if c_name is not null then
    execute format('alter table public.expenses drop constraint %I', c_name);
  end if;
end $$;

-- db/migrations/20260213_expenses_delete_admin.sql
drop policy if exists "expenses_delete_admin" on public.expenses;
create policy "expenses_delete_admin"
  on public.expenses for delete
  to authenticated
  using (public.is_admin(auth.uid()));

-- db/migrations/20260213_progress_certificates.sql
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

-- db/migrations/20260215_business_ops_extensions.sql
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

-- db/migrations/20260215_role_voditelj.sql
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('admin', 'voditelj', 'radnik'));

create or replace function public.is_admin(uid uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = uid
      and p.role in ('admin', 'voditelj')
  );
$$;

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

-- db/migrations/20260218_app_settings.sql
create table if not exists public.app_settings (
  id boolean primary key default true check (id),
  app_name text not null default 'Gradnja Business Manager',
  company_name text not null default 'Gradnja Business Manager',
  company_address text,
  company_oib text,
  default_currency text not null default 'EUR',
  amount_format text not null default 'hr' check (amount_format in ('hr', 'us')),
  feature_toggles jsonb not null default '{}'::jsonb,
  invoice_prefix text not null default 'INV',
  reminder_enabled boolean not null default true,
  reminder_upcoming_days int not null default 3 check (reminder_upcoming_days between 1 and 30),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into public.app_settings (id)
values (true)
on conflict (id) do nothing;

alter table public.app_settings enable row level security;

drop policy if exists "app_settings_read_public" on public.app_settings;
create policy "app_settings_read_public"
  on public.app_settings for select
  to anon, authenticated
  using (true);

drop policy if exists "app_settings_admin_insert" on public.app_settings;
create policy "app_settings_admin_insert"
  on public.app_settings for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  );

drop policy if exists "app_settings_admin_update" on public.app_settings;
create policy "app_settings_admin_update"
  on public.app_settings for update
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  )
  with check (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  );

-- db/migrations/20260218_enterprise_suite.sql
alter table public.projects
  drop constraint if exists projects_status_check;

alter table public.projects
  add constraint projects_status_check
  check (status in ('aktivan', 'zavrsen', 'arhiviran'));

alter table public.projects
  add column if not exists archived_at timestamptz;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  message text not null,
  level text not null default 'info' check (level in ('info', 'warning', 'error', 'success')),
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists idx_notifications_user_read on public.notifications(user_id, is_read, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own"
  on public.notifications for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

drop policy if exists "notifications_insert_admin_or_own" on public.notifications;
create policy "notifications_insert_admin_or_own"
  on public.notifications for insert
  to authenticated
  with check (public.is_admin(auth.uid()) or user_id = auth.uid());

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own"
  on public.notifications for update
  to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()))
  with check (user_id = auth.uid() or public.is_admin(auth.uid()));

drop policy if exists "notifications_delete_own" on public.notifications;
create policy "notifications_delete_own"
  on public.notifications for delete
  to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

create table if not exists public.invoice_reminder_logs (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  reminder_type text not null check (reminder_type in ('upcoming', 'overdue')),
  sent_to text,
  channel text not null default 'in_app' check (channel in ('in_app', 'email', 'webhook')),
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'mock')),
  response_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(invoice_id, reminder_type, channel, created_at)
);

create index if not exists idx_invoice_reminder_logs_invoice on public.invoice_reminder_logs(invoice_id, created_at desc);

alter table public.invoice_reminder_logs enable row level security;

drop policy if exists "invoice_reminder_logs_admin_select" on public.invoice_reminder_logs;
create policy "invoice_reminder_logs_admin_select"
  on public.invoice_reminder_logs for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "invoice_reminder_logs_admin_insert" on public.invoice_reminder_logs;
create policy "invoice_reminder_logs_admin_insert"
  on public.invoice_reminder_logs for insert
  to authenticated
  with check (public.is_admin(auth.uid()));

create table if not exists public.api_rate_limits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  window_start timestamptz not null,
  request_count int not null default 0,
  created_at timestamptz not null default now(),
  unique(user_id, endpoint, window_start)
);

create index if not exists idx_api_rate_limits_window on public.api_rate_limits(endpoint, window_start desc);

alter table public.api_rate_limits enable row level security;

drop policy if exists "api_rate_limits_admin_select" on public.api_rate_limits;
create policy "api_rate_limits_admin_select"
  on public.api_rate_limits for select
  to authenticated
  using (public.is_admin(auth.uid()) or user_id = auth.uid());

drop policy if exists "api_rate_limits_insert_own" on public.api_rate_limits;
create policy "api_rate_limits_insert_own"
  on public.api_rate_limits for insert
  to authenticated
  with check (public.is_admin(auth.uid()) or user_id = auth.uid());

drop policy if exists "api_rate_limits_update_own" on public.api_rate_limits;
create policy "api_rate_limits_update_own"
  on public.api_rate_limits for update
  to authenticated
  using (public.is_admin(auth.uid()) or user_id = auth.uid())
  with check (public.is_admin(auth.uid()) or user_id = auth.uid());

create table if not exists public.export_jobs (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references auth.users(id) on delete cascade,
  job_type text not null check (job_type in ('accounting_zip', 'pdf_situation', 'pdf_invoice', 'custom_export')),
  params jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'processing', 'completed', 'failed')),
  result_url text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_export_jobs_status_created on public.export_jobs(status, created_at);

alter table public.export_jobs enable row level security;

drop policy if exists "export_jobs_select_own" on public.export_jobs;
create policy "export_jobs_select_own"
  on public.export_jobs for select
  to authenticated
  using (requested_by = auth.uid() or public.is_admin(auth.uid()));

drop policy if exists "export_jobs_insert_own" on public.export_jobs;
create policy "export_jobs_insert_own"
  on public.export_jobs for insert
  to authenticated
  with check (requested_by = auth.uid() or public.is_admin(auth.uid()));

drop policy if exists "export_jobs_update_admin" on public.export_jobs;
create policy "export_jobs_update_admin"
  on public.export_jobs for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "export_jobs_delete_admin" on public.export_jobs;
create policy "export_jobs_delete_admin"
  on public.export_jobs for delete
  to authenticated
  using (public.is_admin(auth.uid()));

create table if not exists public.download_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  params jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_download_history_user_created on public.download_history(user_id, created_at desc);

alter table public.download_history enable row level security;

drop policy if exists "download_history_select_own" on public.download_history;
create policy "download_history_select_own"
  on public.download_history for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

drop policy if exists "download_history_insert_own" on public.download_history;
create policy "download_history_insert_own"
  on public.download_history for insert
  to authenticated
  with check (user_id = auth.uid() or public.is_admin(auth.uid()));

create table if not exists public.situation_comments (
  id uuid primary key default gen_random_uuid(),
  certificate_id uuid not null references public.progress_certificates(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  comment text not null,
  attachment_url text,
  created_at timestamptz not null default now()
);

create index if not exists idx_situation_comments_cert_created on public.situation_comments(certificate_id, created_at desc);

alter table public.situation_comments enable row level security;

drop policy if exists "situation_comments_read_admin" on public.situation_comments;
create policy "situation_comments_read_admin"
  on public.situation_comments for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "situation_comments_insert_admin" on public.situation_comments;
create policy "situation_comments_insert_admin"
  on public.situation_comments for insert
  to authenticated
  with check (public.is_admin(auth.uid()) and author_id = auth.uid());

drop policy if exists "situation_comments_delete_admin" on public.situation_comments;
create policy "situation_comments_delete_admin"
  on public.situation_comments for delete
  to authenticated
  using (public.is_admin(auth.uid()));

create table if not exists public.invoice_comments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  comment text not null,
  attachment_url text,
  created_at timestamptz not null default now()
);

create index if not exists idx_invoice_comments_invoice_created on public.invoice_comments(invoice_id, created_at desc);

alter table public.invoice_comments enable row level security;

drop policy if exists "invoice_comments_read_admin" on public.invoice_comments;
create policy "invoice_comments_read_admin"
  on public.invoice_comments for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "invoice_comments_insert_admin" on public.invoice_comments;
create policy "invoice_comments_insert_admin"
  on public.invoice_comments for insert
  to authenticated
  with check (public.is_admin(auth.uid()) and author_id = auth.uid());

drop policy if exists "invoice_comments_delete_admin" on public.invoice_comments;
create policy "invoice_comments_delete_admin"
  on public.invoice_comments for delete
  to authenticated
  using (public.is_admin(auth.uid()));

-- db/migrations/20260218_member_permissions.sql
create table if not exists public.member_permissions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  dashboard boolean not null default true,
  notifications boolean not null default true,
  search boolean not null default true,
  projects boolean not null default true,
  quick_entry boolean not null default true,
  cost_sheets boolean not null default false,
  situations boolean not null default false,
  change_orders boolean not null default false,
  alerts boolean not null default false,
  audit boolean not null default false,
  expenses boolean not null default true,
  income boolean not null default true,
  workers boolean not null default true,
  work_logs boolean not null default true,
  ai boolean not null default false,
  accounting_export boolean not null default false,
  receipts boolean not null default false,
  export boolean not null default true,
  settings boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.member_permissions enable row level security;

drop policy if exists "member_permissions_select_own_or_admin" on public.member_permissions;
create policy "member_permissions_select_own_or_admin"
  on public.member_permissions for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  );

drop policy if exists "member_permissions_admin_insert" on public.member_permissions;
create policy "member_permissions_admin_insert"
  on public.member_permissions for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  );

drop policy if exists "member_permissions_admin_update" on public.member_permissions;
create policy "member_permissions_admin_update"
  on public.member_permissions for update
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  )
  with check (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  );

drop policy if exists "member_permissions_admin_delete" on public.member_permissions;
create policy "member_permissions_admin_delete"
  on public.member_permissions for delete
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  );

insert into public.member_permissions (
  user_id,
  dashboard,
  notifications,
  search,
  projects,
  quick_entry,
  cost_sheets,
  situations,
  change_orders,
  alerts,
  audit,
  expenses,
  income,
  workers,
  work_logs,
  ai,
  accounting_export,
  receipts,
  export,
  settings
)
select
  p.id,
  true,
  true,
  true,
  true,
  true,
  case when p.role in ('admin', 'voditelj') then true else false end,
  case when p.role in ('admin', 'voditelj') then true else false end,
  case when p.role in ('admin', 'voditelj') then true else false end,
  case when p.role in ('admin', 'voditelj') then true else false end,
  case when p.role in ('admin', 'voditelj') then true else false end,
  true,
  true,
  true,
  true,
  case when p.role in ('admin', 'voditelj') then true else false end,
  case when p.role in ('admin', 'voditelj') then true else false end,
  case when p.role in ('admin', 'voditelj') then true else false end,
  true,
  case when p.role = 'admin' then true else false end
from public.profiles p
on conflict (user_id) do nothing;

-- db/migrations/20260218_member_permissions_hook.sql
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, role)
  values (new.id, new.email, 'radnik')
  on conflict (id) do nothing;

  insert into public.member_permissions (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

-- db/migrations/20260218_productivity_foundation.sql
alter table public.expenses
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid references auth.users(id) on delete set null;

alter table public.income
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid references auth.users(id) on delete set null;

alter table public.work_logs
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid references auth.users(id) on delete set null;

alter table public.cost_sheet_items
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid references auth.users(id) on delete set null;

create index if not exists idx_expenses_deleted_at on public.expenses(deleted_at);
create index if not exists idx_income_deleted_at on public.income(deleted_at);
create index if not exists idx_work_logs_deleted_at on public.work_logs(deleted_at);
create index if not exists idx_cost_sheet_items_deleted_at on public.cost_sheet_items(deleted_at);

create table if not exists public.project_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, project_id)
);

create index if not exists idx_project_favorites_project_id on public.project_favorites(project_id);

alter table public.project_favorites enable row level security;

drop policy if exists "project_favorites_select_own" on public.project_favorites;
create policy "project_favorites_select_own"
  on public.project_favorites for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

drop policy if exists "project_favorites_insert_own" on public.project_favorites;
create policy "project_favorites_insert_own"
  on public.project_favorites for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "project_favorites_delete_own" on public.project_favorites;
create policy "project_favorites_delete_own"
  on public.project_favorites for delete
  to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

create table if not exists public.saved_views (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  module text not null,
  name text not null,
  filters jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(user_id, module, name)
);

create index if not exists idx_saved_views_user_module on public.saved_views(user_id, module);

alter table public.saved_views enable row level security;

drop policy if exists "saved_views_select_own" on public.saved_views;
create policy "saved_views_select_own"
  on public.saved_views for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "saved_views_insert_own" on public.saved_views;
create policy "saved_views_insert_own"
  on public.saved_views for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "saved_views_update_own" on public.saved_views;
create policy "saved_views_update_own"
  on public.saved_views for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "saved_views_delete_own" on public.saved_views;
create policy "saved_views_delete_own"
  on public.saved_views for delete
  to authenticated
  using (user_id = auth.uid());

create table if not exists public.cost_sheet_versions (
  id uuid primary key default gen_random_uuid(),
  cost_sheet_id uuid not null references public.cost_sheets(id) on delete cascade,
  version_no int not null,
  snapshot jsonb not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique(cost_sheet_id, version_no)
);

create index if not exists idx_cost_sheet_versions_sheet_created on public.cost_sheet_versions(cost_sheet_id, created_at desc);

alter table public.cost_sheet_versions enable row level security;

drop policy if exists "cost_sheet_versions_admin_select" on public.cost_sheet_versions;
create policy "cost_sheet_versions_admin_select"
  on public.cost_sheet_versions for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "cost_sheet_versions_admin_insert" on public.cost_sheet_versions;
create policy "cost_sheet_versions_admin_insert"
  on public.cost_sheet_versions for insert
  to authenticated
  with check (public.is_admin(auth.uid()));

create table if not exists public.editor_locks (
  id uuid primary key default gen_random_uuid(),
  resource_type text not null,
  resource_id uuid not null,
  locked_by uuid not null references auth.users(id) on delete cascade,
  locked_until timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(resource_type, resource_id)
);

create index if not exists idx_editor_locks_resource on public.editor_locks(resource_type, resource_id);
create index if not exists idx_editor_locks_locked_until on public.editor_locks(locked_until);

alter table public.editor_locks enable row level security;

drop policy if exists "editor_locks_admin_select" on public.editor_locks;
create policy "editor_locks_admin_select"
  on public.editor_locks for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "editor_locks_admin_insert" on public.editor_locks;
create policy "editor_locks_admin_insert"
  on public.editor_locks for insert
  to authenticated
  with check (public.is_admin(auth.uid()));

drop policy if exists "editor_locks_admin_update" on public.editor_locks;
create policy "editor_locks_admin_update"
  on public.editor_locks for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "editor_locks_admin_delete" on public.editor_locks;
create policy "editor_locks_admin_delete"
  on public.editor_locks for delete
  to authenticated
  using (public.is_admin(auth.uid()));

create table if not exists public.project_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  comment text not null,
  attachment_url text,
  created_at timestamptz not null default now()
);

create index if not exists idx_project_comments_project_created on public.project_comments(project_id, created_at desc);

alter table public.project_comments enable row level security;

drop policy if exists "project_comments_read_all" on public.project_comments;
create policy "project_comments_read_all"
  on public.project_comments for select
  to authenticated
  using (true);

drop policy if exists "project_comments_admin_insert" on public.project_comments;
create policy "project_comments_admin_insert"
  on public.project_comments for insert
  to authenticated
  with check (public.is_admin(auth.uid()) and author_id = auth.uid());

drop policy if exists "project_comments_admin_update" on public.project_comments;
create policy "project_comments_admin_update"
  on public.project_comments for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "project_comments_admin_delete" on public.project_comments;
create policy "project_comments_admin_delete"
  on public.project_comments for delete
  to authenticated
  using (public.is_admin(auth.uid()));

-- db/migrations/20260218_profiles_is_active.sql
alter table public.profiles
  add column if not exists is_active boolean not null default true;

create index if not exists idx_profiles_is_active on public.profiles(is_active);

-- db/migrations/20260220_expenses_scope_overhead.sql
alter table public.expenses
  add column if not exists scope text not null default 'project';

update public.expenses
set scope = 'project'
where scope is null;

alter table public.expenses
  alter column project_id drop not null;

do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conrelid = 'public.expenses'::regclass
      and conname = 'expenses_scope_check'
  ) then
    alter table public.expenses drop constraint expenses_scope_check;
  end if;
end $$;

alter table public.expenses
  add constraint expenses_scope_check
  check (scope in ('project', 'overhead'));

do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conrelid = 'public.expenses'::regclass
      and conname = 'expenses_scope_project_id_check'
  ) then
    alter table public.expenses drop constraint expenses_scope_project_id_check;
  end if;
end $$;

alter table public.expenses
  add constraint expenses_scope_project_id_check
  check (
    (scope = 'project' and project_id is not null)
    or (scope = 'overhead' and project_id is null)
  );

create index if not exists idx_expenses_scope on public.expenses(scope);
create index if not exists idx_expenses_scope_date on public.expenses(scope, date);

-- db/migrations/20260224_app_settings_amount_format.sql
alter table public.app_settings
  add column if not exists amount_format text not null default 'hr';

update public.app_settings
set amount_format = case
  when amount_format in ('hr', 'us') then amount_format
  else 'hr'
end;

alter table public.app_settings
  drop constraint if exists app_settings_amount_format_check;

alter table public.app_settings
  add constraint app_settings_amount_format_check
  check (amount_format in ('hr', 'us'));

-- db/migrations/20260224_app_settings_feature_toggles.sql
alter table public.app_settings
  add column if not exists feature_toggles jsonb not null default '{}'::jsonb;

update public.app_settings
set feature_toggles = '{}'::jsonb
where feature_toggles is null;

-- db/migrations/20260226_asset_items_inventory.sql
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

-- db/migrations/20260226_legacy_situation_archives.sql
create table if not exists public.legacy_situation_archives (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  total_net_cents bigint not null default 0 check (total_net_cents >= 0),
  paid_to_date_net_cents bigint not null default 0 check (paid_to_date_net_cents >= 0),
  pdf_url text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_legacy_situations_project_created
  on public.legacy_situation_archives(project_id, created_at desc);

alter table public.legacy_situation_archives enable row level security;

drop policy if exists "legacy_situations_admin_select" on public.legacy_situation_archives;
create policy "legacy_situations_admin_select"
  on public.legacy_situation_archives
  for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "legacy_situations_admin_insert" on public.legacy_situation_archives;
create policy "legacy_situations_admin_insert"
  on public.legacy_situation_archives
  for insert
  to authenticated
  with check (public.is_admin(auth.uid()) and created_by = auth.uid());

drop policy if exists "legacy_situations_admin_delete" on public.legacy_situation_archives;
create policy "legacy_situations_admin_delete"
  on public.legacy_situation_archives
  for delete
  to authenticated
  using (public.is_admin(auth.uid()));

-- db/migrations/20260226_progress_certificates_collected_to_date.sql
alter table public.progress_certificates
  add column if not exists collected_to_date_cents bigint not null default 0;

update public.progress_certificates
set collected_to_date_cents = 0
where collected_to_date_cents is null;

-- db/migrations/20260302_app_settings_sidebar_theme.sql
alter table public.app_settings
  add column if not exists sidebar_theme text not null default 'blue'
  check (sidebar_theme in ('blue', 'emerald', 'slate', 'amber'));

-- db/migrations/20260312_cost_sheet_item_estimates.sql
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

-- db/migrations/20260312_material_price_catalog.sql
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

-- db/migrations/20260312_material_price_catalog_icons.sql
alter table public.material_price_catalog
  add column if not exists icon_key text not null default 'generic';

update public.material_price_catalog
set icon_key = 'generic'
where icon_key is null or btrim(icon_key) = '';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'material_price_catalog_icon_key_check'
      and conrelid = 'public.material_price_catalog'::regclass
  ) then
    alter table public.material_price_catalog
      add constraint material_price_catalog_icon_key_check
      check (
        icon_key in (
          'generic',
          'brick',
          'concrete',
          'sand',
          'steel',
          'wood',
          'insulation',
          'paint',
          'pipe',
          'cable',
          'roof',
          'tile',
          'glass'
        )
      );
  end if;
end $$;

-- db/migrations/20260312_material_price_catalog_pieces_unit.sql
alter table public.material_price_catalog
  add column if not exists pieces_unit text;

update public.material_price_catalog
set pieces_unit = coalesce(pieces_unit, unit)
where pieces_per_unit is not null
  and pieces_unit is null;

-- db/migrations/20260312_material_price_catalog_supplier_source.sql
alter table public.material_price_catalog
  add column if not exists supplier text,
  add column if not exists source_url text;

create index if not exists idx_material_price_catalog_supplier
  on public.material_price_catalog(supplier);

-- db/migrations/20260608_construction_book_entries.sql
create table if not exists public.construction_book_entries (
  id uuid primary key default gen_random_uuid(),
  certificate_id uuid not null references public.progress_certificates(id) on delete cascade,
  cost_sheet_item_id uuid not null references public.cost_sheet_items(id) on delete cascade,
  lines jsonb not null default '[]'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique(certificate_id, cost_sheet_item_id)
);

create index if not exists idx_construction_book_entries_certificate_id
  on public.construction_book_entries(certificate_id);
create index if not exists idx_construction_book_entries_cost_sheet_item_id
  on public.construction_book_entries(cost_sheet_item_id);

alter table public.construction_book_entries enable row level security;

drop policy if exists "construction_book_entries_admin_select" on public.construction_book_entries;
create policy "construction_book_entries_admin_select"
  on public.construction_book_entries
  for select
  to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "construction_book_entries_admin_insert" on public.construction_book_entries;
create policy "construction_book_entries_admin_insert"
  on public.construction_book_entries
  for insert
  to authenticated
  with check (public.is_admin(auth.uid()));

drop policy if exists "construction_book_entries_admin_update" on public.construction_book_entries;
create policy "construction_book_entries_admin_update"
  on public.construction_book_entries
  for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "construction_book_entries_admin_delete" on public.construction_book_entries;
create policy "construction_book_entries_admin_delete"
  on public.construction_book_entries
  for delete
  to authenticated
  using (public.is_admin(auth.uid()));

-- db/migrations/20260609_expense_categories.sql
create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.expense_categories (name)
values ('materijal'), ('gorivo'), ('alat'), ('ostalo')
on conflict (name) do nothing;

alter table public.expense_categories enable row level security;

drop policy if exists "expense_categories_read_all" on public.expense_categories;
create policy "expense_categories_read_all"
  on public.expense_categories for select
  to authenticated
  using (true);

drop policy if exists "expense_categories_write_admin" on public.expense_categories;
create policy "expense_categories_write_admin"
  on public.expense_categories for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- db/migrations/20260609_expenses_material_catalog.sql
alter table public.expenses
  add column if not exists material_catalog_id uuid references public.material_price_catalog(id) on delete set null,
  add column if not exists material_quantity numeric(12,3) check (material_quantity >= 0);

create index if not exists idx_expenses_material_catalog
  on public.expenses(material_catalog_id);

-- db/migrations/20260723_atomic_invoice_payment.sql
create or replace function public.mark_invoice_paid_atomic(
  p_invoice_id uuid,
  p_payment_date date
)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_invoice public.invoices%rowtype;
begin
  select *
    into v_invoice
    from public.invoices
   where id = p_invoice_id
   for update;

  if not found then
    raise exception 'Invoice not found';
  end if;

  if v_invoice.status = 'paid' then
    return false;
  end if;

  if v_invoice.status = 'cancelled' then
    raise exception 'Cancelled invoice cannot be marked as paid';
  end if;

  update public.invoices
     set status = 'paid'
   where id = v_invoice.id;

  insert into public.income (project_id, amount, date, note)
  values (
    v_invoice.project_id,
    v_invoice.amount,
    p_payment_date,
    format('Naplata računa %s', v_invoice.invoice_no)
  );

  return true;
end;
$$;

revoke all on function public.mark_invoice_paid_atomic(uuid, date) from public;
revoke all on function public.mark_invoice_paid_atomic(uuid, date) from anon;
grant execute on function public.mark_invoice_paid_atomic(uuid, date) to authenticated;

-- db/migrations/20260930_project_bom_lines.sql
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

-- db/self-host.sql
-- Only active administrators may change member roles or status through the API.
create or replace function public.is_workspace_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin' and is_active
  );
$$;

revoke all on function public.is_workspace_admin() from public;
grant execute on function public.is_workspace_admin() to authenticated;

drop policy if exists "profiles_update_self_or_admin" on public.profiles;
create policy "profiles_update_admin"
  on public.profiles for update to authenticated
  using ((select public.is_workspace_admin()))
  with check ((select public.is_workspace_admin()));

update storage.buckets set public = false where id = 'receipts';

drop policy if exists "receipt_read_public" on storage.objects;
create policy "receipt_read_active_members"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'receipts'
    and exists (
      select 1 from public.profiles
      where id = (select auth.uid()) and is_active
    )
  );

-- Newly created Supabase projects may require explicit Data API grants.
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- Inactive accounts must also be blocked when they call the Data API directly.
create or replace function public.is_workspace_member()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and is_active
  );
$$;

revoke all on function public.is_workspace_member() from public;
grant execute on function public.is_workspace_member() to authenticated;

do $$
declare
  table_name text;
begin
  for table_name in
    select relname from pg_class
    where relnamespace = 'public'::regnamespace and relrowsecurity and relname <> 'profiles'
  loop
    execute format(
      'create policy active_workspace_member on public.%I as restrictive for all to authenticated
       using ((select public.is_workspace_member())) with check ((select public.is_workspace_member()))',
       table_name
    );
  end loop;
end
$$;

create policy active_member_receipt_access
  on storage.objects as restrictive for all to authenticated
  using (
    bucket_id <> 'receipts' or (
      (select public.is_workspace_member())
      and (
        (storage.foldername(name))[2] is distinct from 'legacy-situations'
        or (select public.is_admin(auth.uid()))
      )
    )
  )
  with check (
    bucket_id <> 'receipts' or (select public.is_workspace_member())
  );

create or replace function public.is_admin(uid uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = uid and role in ('admin', 'voditelj') and is_active
  );
$$;

-- Login reads only the workspace name before a member has authenticated.
revoke all on public.app_settings from anon;
grant select(app_name) on public.app_settings to anon;

-- Default new English workspaces to the English number format.
alter table public.app_settings alter column amount_format set default 'us';
update public.app_settings set amount_format = 'us' where id = true;

COMMIT;
