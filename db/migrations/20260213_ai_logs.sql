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
