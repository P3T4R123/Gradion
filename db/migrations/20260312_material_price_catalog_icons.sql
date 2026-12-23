alter table public.material_price_catalog
  add column if not exists icon_key text not null default 'generic';

update public.material_price_catalog
set icon_key = 'generic'
where icon_key is null or btrim(icon_key) = '';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'material_price_catalog_icon_key_check'
      and conrelid = 'public.material_price_catalog'::regclass
  ) then
    alter table public.material_price_catalog
      add constraint material_price_catalog_icon_key_check
      check (
        icon_key in (
          'generic',
          'brick',
          'concrete',
          'sand',
          'steel',
          'wood',
          'insulation',
          'paint',
          'pipe',
          'cable',
          'roof',
          'tile',
          'glass'
        )
      );
  end if;
end $$;
