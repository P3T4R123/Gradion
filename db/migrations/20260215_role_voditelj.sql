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
