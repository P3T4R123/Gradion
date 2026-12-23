create or replace function public.mark_invoice_paid_atomic(
  p_invoice_id uuid,
  p_payment_date date
)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_invoice public.invoices%rowtype;
begin
  select *
    into v_invoice
    from public.invoices
   where id = p_invoice_id
   for update;

  if not found then
    raise exception 'Invoice not found';
  end if;

  if v_invoice.status = 'paid' then
    return false;
  end if;

  if v_invoice.status = 'cancelled' then
    raise exception 'Cancelled invoice cannot be marked as paid';
  end if;

  update public.invoices
     set status = 'paid'
   where id = v_invoice.id;

  insert into public.income (project_id, amount, date, note)
  values (
    v_invoice.project_id,
    v_invoice.amount,
    p_payment_date,
    format('Naplata računa %s', v_invoice.invoice_no)
  );

  return true;
end;
$$;

revoke all on function public.mark_invoice_paid_atomic(uuid, date) from public;
revoke all on function public.mark_invoice_paid_atomic(uuid, date) from anon;
grant execute on function public.mark_invoice_paid_atomic(uuid, date) to authenticated;
