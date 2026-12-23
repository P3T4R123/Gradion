do $$
declare
  c_name text;
begin
  select conname
  into c_name
  from pg_constraint
  where conrelid = 'public.expenses'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%category%'
  limit 1;

  if c_name is not null then
    execute format('alter table public.expenses drop constraint %I', c_name);
  end if;
end $$;
