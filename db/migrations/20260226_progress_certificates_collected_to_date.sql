alter table public.progress_certificates
  add column if not exists collected_to_date_cents bigint not null default 0;

update public.progress_certificates
set collected_to_date_cents = 0
where collected_to_date_cents is null;
