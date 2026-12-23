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
