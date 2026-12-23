alter table public.material_price_catalog
  add column if not exists pieces_unit text;

update public.material_price_catalog
set pieces_unit = coalesce(pieces_unit, unit)
where pieces_per_unit is not null
  and pieces_unit is null;
