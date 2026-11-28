-- Run AFTER schema.sql. Creates default settings and a helper to promote an
-- existing Supabase Auth user to administrator.

insert into public.settings (key, value) values
  ('institution_name', 'Northstar Institute of Technology'),
  ('contact_email', 'admissions@northstar.example'),
  ('mark_min', '0'),
  ('mark_max', '1000'),
  ('page_size', '10')
on conflict (key) do nothing;

-- 1. In Supabase Dashboard -> Authentication -> Users, create the admin user
--    (email + password). Then run:
--      select public.bootstrap_admin('admin@your-domain.com');
-- 2. Sign in through /login.html. Teacher accounts are created from the
--    Admin Dashboard -> Teacher Management page.
create or replace function public.bootstrap_admin(p_email text)
returns public.profiles
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_id uuid;
  v_name text;
begin
  select u.id, coalesce(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1))
    into v_id, v_name
  from auth.users u
  where lower(u.email) = lower(p_email)
  limit 1;

  if v_id is null then
    raise exception 'No Supabase Auth user found for %', p_email;
  end if;

  insert into public.profiles (id, role, full_name, email, is_active, permissions)
  values (
    v_id,
    'admin',
    v_name,
    lower(p_email),
    true,
    '{"manageTeachers":true,"editAnyStudent":true,"deleteAnyStudent":true,"viewAnyStudent":true}'::jsonb
  )
  on conflict (id) do update
    set role = 'admin',
        is_active = true,
        email = excluded.email,
        updated_at = now();

  return (select p from public.profiles p where p.id = v_id);
end $$;

revoke all on function public.bootstrap_admin(text) from public;
grant execute on function public.bootstrap_admin(text) to service_role;
