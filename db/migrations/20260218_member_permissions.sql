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
