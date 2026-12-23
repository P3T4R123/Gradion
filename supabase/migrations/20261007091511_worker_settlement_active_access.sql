-- Financial access also requires an active profile, including direct Data API calls.
alter policy worker_pay_rates_manager on public.worker_pay_rates
using (public.is_admin((select auth.uid())) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active))
with check (public.is_admin((select auth.uid())) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active));
alter policy worker_payments_manager_read on public.worker_payments
using (public.is_admin((select auth.uid())) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active));
alter policy worker_payments_manager_insert on public.worker_payments
with check (public.is_admin((select auth.uid())) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active)
  and created_by=(select auth.uid()) and cancelled_at is null);
alter policy worker_payments_manager_cancel on public.worker_payments
using (public.is_admin((select auth.uid())) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active))
with check (public.is_admin((select auth.uid())) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.is_active)
  and cancelled_by=(select auth.uid()));
