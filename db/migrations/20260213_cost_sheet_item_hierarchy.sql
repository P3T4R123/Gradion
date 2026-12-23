alter table public.cost_sheet_items
  add column if not exists item_type text not null default 'item'
    check (item_type in ('category', 'item', 'subitem'));

alter table public.cost_sheet_items
  add column if not exists parent_item_id uuid references public.cost_sheet_items(id) on delete cascade;

alter table public.cost_sheet_items
  add column if not exists sub_label text;

create index if not exists idx_cost_sheet_items_parent_item_id
  on public.cost_sheet_items(parent_item_id);
