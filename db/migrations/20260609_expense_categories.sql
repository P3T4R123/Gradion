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
