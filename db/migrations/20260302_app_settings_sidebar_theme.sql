alter table public.app_settings
  add column if not exists sidebar_theme text not null default 'blue'
  check (sidebar_theme in ('blue', 'emerald', 'slate', 'amber'));
