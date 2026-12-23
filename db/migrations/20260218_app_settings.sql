create table if not exists public.app_settings (
  id boolean primary key default true check (id),
  app_name text not null default 'Gradnja Business Manager',
  company_name text not null default 'Gradnja Business Manager',
  company_address text,
  company_oib text,
  default_currency text not null default 'EUR',
  amount_format text not null default 'hr' check (amount_format in ('hr', 'us')),
  feature_toggles jsonb not null default '{}'::jsonb,
  invoice_prefix text not null default 'INV',
  reminder_enabled boolean not null default true,
  reminder_upcoming_days int not null default 3 check (reminder_upcoming_days between 1 and 30),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into public.app_settings (id)
values (true)
on conflict (id) do nothing;

alter table public.app_settings enable row level security;

drop policy if exists "app_settings_read_public" on public.app_settings;
create policy "app_settings_read_public"
  on public.app_settings for select
  to anon, authenticated
  using (true);

drop policy if exists "app_settings_admin_insert" on public.app_settings;
create policy "app_settings_admin_insert"
  on public.app_settings for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  );

drop policy if exists "app_settings_admin_update" on public.app_settings;
create policy "app_settings_admin_update"
  on public.app_settings for update
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  )
  with check (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
    )
  );
