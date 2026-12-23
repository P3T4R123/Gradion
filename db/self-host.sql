-- Only active administrators may change member roles or status through the API.
create or replace function public.is_workspace_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin' and is_active
  );
$$;

revoke all on function public.is_workspace_admin() from public;
grant execute on function public.is_workspace_admin() to authenticated;

drop policy if exists "profiles_update_self_or_admin" on public.profiles;
create policy "profiles_update_admin"
  on public.profiles for update to authenticated
  using ((select public.is_workspace_admin()))
  with check ((select public.is_workspace_admin()));

update storage.buckets set public = false where id = 'receipts';

drop policy if exists "receipt_read_public" on storage.objects;
create policy "receipt_read_active_members"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'receipts'
    and exists (
      select 1 from public.profiles
      where id = (select auth.uid()) and is_active
    )
  );

-- Newly created Supabase projects may require explicit Data API grants.
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- Inactive accounts must also be blocked when they call the Data API directly.
create or replace function public.is_workspace_member()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and is_active
  );
$$;

revoke all on function public.is_workspace_member() from public;
grant execute on function public.is_workspace_member() to authenticated;

do $$
declare
  table_name text;
begin
  for table_name in
    select relname from pg_class
    where relnamespace = 'public'::regnamespace and relrowsecurity and relname <> 'profiles'
  loop
    execute format(
      'create policy active_workspace_member on public.%I as restrictive for all to authenticated
       using ((select public.is_workspace_member())) with check ((select public.is_workspace_member()))',
       table_name
    );
  end loop;
end
$$;

create policy active_member_receipt_access
  on storage.objects as restrictive for all to authenticated
  using (
    bucket_id <> 'receipts' or (
      (select public.is_workspace_member())
      and (
        (storage.foldername(name))[2] is distinct from 'legacy-situations'
        or (select public.is_admin(auth.uid()))
      )
    )
  )
  with check (
    bucket_id <> 'receipts' or (select public.is_workspace_member())
  );

create or replace function public.is_admin(uid uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = uid and role in ('admin', 'voditelj') and is_active
  );
$$;

-- Login reads only the workspace name before a member has authenticated.
revoke all on public.app_settings from anon;
grant select(app_name) on public.app_settings to anon;

-- Default new English workspaces to the English number format.
alter table public.app_settings alter column amount_format set default 'us';
update public.app_settings set amount_format = 'us' where id = true;
