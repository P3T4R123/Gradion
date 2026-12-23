alter table public.expenses
  add column if not exists material_catalog_id uuid references public.material_price_catalog(id) on delete set null,
  add column if not exists material_quantity numeric(12,3) check (material_quantity >= 0);

create index if not exists idx_expenses_material_catalog
  on public.expenses(material_catalog_id);
