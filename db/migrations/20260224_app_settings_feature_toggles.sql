alter table public.app_settings
  add column if not exists feature_toggles jsonb not null default '{}'::jsonb;

update public.app_settings
set feature_toggles = '{}'::jsonb
where feature_toggles is null;
