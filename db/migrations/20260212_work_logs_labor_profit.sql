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
