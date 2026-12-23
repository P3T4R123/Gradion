create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, role)
  values (new.id, new.email, 'radnik')
  on conflict (id) do nothing;

  insert into public.member_permissions (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;
