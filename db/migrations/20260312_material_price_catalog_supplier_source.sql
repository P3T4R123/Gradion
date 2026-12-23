alter table public.material_price_catalog
  add column if not exists supplier text,
  add column if not exists source_url text;

create index if not exists idx_material_price_catalog_supplier
  on public.material_price_catalog(supplier);
