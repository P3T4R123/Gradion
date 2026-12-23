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
