-- Replace the email below with the address of the confirmed user you created
-- in Authentication → Users. Run this only from your Supabase SQL Editor.
update public.profiles
set role = 'admin', is_active = true
where email = 'admin@example.com'
returning id, email, role;
