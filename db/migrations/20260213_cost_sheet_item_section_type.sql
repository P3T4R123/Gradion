alter table public.cost_sheet_items
  drop constraint if exists cost_sheet_items_item_type_check;

alter table public.cost_sheet_items
  add constraint cost_sheet_items_item_type_check
  check (item_type in ('category', 'section', 'item', 'subitem'));
