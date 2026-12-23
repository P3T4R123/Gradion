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
