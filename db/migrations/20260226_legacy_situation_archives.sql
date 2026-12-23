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
