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
