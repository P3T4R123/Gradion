alter table public.app_settings
  add column if not exists amount_format text not null default 'hr';

update public.app_settings
set amount_format = case
  when amount_format in ('hr', 'us') then amount_format
  else 'hr'
end;

alter table public.app_settings
  drop constraint if exists app_settings_amount_format_check;

alter table public.app_settings
  add constraint app_settings_amount_format_check
  check (amount_format in ('hr', 'us'));
