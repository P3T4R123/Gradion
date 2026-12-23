-- Agreed remuneration and dated payments, separate from payroll estimates/expenses.
alter table public.workers
  add column pay_basis text not null default 'hourly' check (pay_basis in ('hourly','daily')),
  add column daily_rate numeric(12,2) not null default 0 check (daily_rate >= 0),
  add column daily_mode text not null default 'full' check (daily_mode in ('full','proportional')),
  add column daily_hours numeric(5,2) not null default 8 check (daily_hours > 0 and daily_hours <= 24),
  add column pay_effective_from date not null default '1900-01-01';

create table public.worker_pay_rates (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers(id),
  effective_from date not null,
  pay_basis text not null check (pay_basis in ('hourly','daily')),
  rate numeric(12,2) not null check (rate >= 0),
  daily_mode text not null default 'full' check (daily_mode in ('full','proportional')),
  daily_hours numeric(5,2) not null default 8 check (daily_hours > 0 and daily_hours <= 24),
  created_at timestamptz not null default now(),
  unique(worker_id,effective_from)
);
insert into public.worker_pay_rates(worker_id,effective_from,pay_basis,rate)
select id,'1900-01-01','hourly',greatest(hourly_rate,0) from public.workers;

create table public.worker_payments (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references public.workers(id),
  payment_date date not null,
  amount numeric(12,2) not null check (amount > 0),
  kind text not null default 'payment' check (kind in ('payment','advance')),
  note text not null default '' check (length(note) <= 500),
  request_id text not null unique default gen_random_uuid()::text,
  created_by uuid not null default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles(id),
  cancellation_reason text,
  check ((cancelled_at is null and cancelled_by is null and cancellation_reason is null)
    or (cancelled_at is not null and cancelled_by is not null and length(trim(cancellation_reason)) between 1 and 500))
);
create index worker_payments_worker_date_idx on public.worker_payments(worker_id,payment_date,id);

alter table public.worker_pay_rates enable row level security;
alter table public.worker_payments enable row level security;
create policy worker_pay_rates_manager on public.worker_pay_rates for all to authenticated
using (public.is_admin((select auth.uid()))) with check (public.is_admin((select auth.uid())));
create policy worker_payments_manager_read on public.worker_payments for select to authenticated
using (public.is_admin((select auth.uid())));
create policy worker_payments_manager_insert on public.worker_payments for insert to authenticated
with check (public.is_admin((select auth.uid())) and created_by = (select auth.uid()) and cancelled_at is null);
create policy worker_payments_manager_cancel on public.worker_payments for update to authenticated
using (public.is_admin((select auth.uid())))
with check (public.is_admin((select auth.uid())) and cancelled_by = (select auth.uid()));
grant select,insert,update on public.worker_pay_rates,public.worker_payments to authenticated;
revoke all on public.worker_pay_rates,public.worker_payments from anon;

create function public.record_worker_pay_rate() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if TG_OP = 'INSERT' then
    -- Initial terms cover any backdated work entered for a newly created worker.
    insert into public.worker_pay_rates(worker_id,effective_from,pay_basis,rate,daily_mode,daily_hours)
    values (NEW.id,'1900-01-01',NEW.pay_basis,
      case when NEW.pay_basis='daily' then NEW.daily_rate else NEW.hourly_rate end,NEW.daily_mode,NEW.daily_hours);
  elsif (NEW.pay_basis,NEW.hourly_rate,NEW.daily_rate,NEW.daily_mode,NEW.daily_hours,NEW.pay_effective_from)
      is distinct from (OLD.pay_basis,OLD.hourly_rate,OLD.daily_rate,OLD.daily_mode,OLD.daily_hours,OLD.pay_effective_from) then
    if NEW.pay_effective_from = OLD.pay_effective_from then
      NEW.pay_effective_from := (now() at time zone 'Europe/Zagreb')::date;
    end if;
    insert into public.worker_pay_rates(worker_id,effective_from,pay_basis,rate,daily_mode,daily_hours)
    values (NEW.id,NEW.pay_effective_from,NEW.pay_basis,
      case when NEW.pay_basis='daily' then NEW.daily_rate else NEW.hourly_rate end,NEW.daily_mode,NEW.daily_hours)
    on conflict (worker_id,effective_from) do update set pay_basis=excluded.pay_basis,rate=excluded.rate,
      daily_mode=excluded.daily_mode,daily_hours=excluded.daily_hours;
  end if;
  return NEW;
end;
$$;
create trigger workers_record_initial_pay_rate after insert on public.workers
for each row execute function public.record_worker_pay_rate();
create trigger workers_record_pay_rate before update on public.workers
for each row execute function public.record_worker_pay_rate();

create function public.guard_worker_payment_update() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if OLD.cancelled_at is not null or NEW.cancelled_at is null
    or (NEW.id,NEW.worker_id,NEW.payment_date,NEW.amount,NEW.kind,NEW.note,NEW.request_id,NEW.created_by,NEW.created_at)
       is distinct from (OLD.id,OLD.worker_id,OLD.payment_date,OLD.amount,OLD.kind,OLD.note,OLD.request_id,OLD.created_by,OLD.created_at) then
    raise exception 'Cancel the original payment with a reason before recording a corrected payment.';
  end if;
  return NEW;
end;
$$;
create trigger worker_payments_guard_update before update on public.worker_payments
for each row execute function public.guard_worker_payment_update();
revoke all on function public.record_worker_pay_rate(),public.guard_worker_payment_update() from public,anon;
grant execute on function public.record_worker_pay_rate(),public.guard_worker_payment_update() to authenticated;
