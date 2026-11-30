-- Student Management System — Supabase / PostgreSQL schema
-- Run this in the Supabase SQL Editor (or with the Supabase CLI) BEFORE seed.sql.
-- The Node backend uses the service-role key on the server only; RLS below also
-- protects direct PostgREST/anon access.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'teacher')),
  full_name text not null check (char_length(full_name) between 2 and 100),
  email text not null unique,
  -- Not used for Supabase Auth logins. Kept nullable for schema compatibility
  -- with the local demo adapter; never populate with plain-text passwords.
  password_hash text,
  teacher_code_hash text,
  teacher_code_enc text,
  teacher_code_hint text,
  is_active boolean not null default true,
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  roll_number text not null unique check (char_length(roll_number) between 3 and 20),
  name text not null check (char_length(name) between 2 and 100),
  course text not null default '',
  branch text not null default '',
  semester text not null default '',
  email text not null,
  contact_number text not null check (contact_number ~ '^[0-9]{10}$'),
  date_of_birth date,
  gender text check (gender in ('Male', 'Female', 'Other', 'Prefer not to say')),
  address text not null default '',
  marks numeric(8,2) not null,
  percentage numeric(5,2),
  admission_year integer check (admission_year between 1900 and 2100),
  photo_url text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  subject text not null default '',
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- One teacher-uploaded image/PDF per student. Base64 keeps the file in the same
-- transactional database as the student record; the Express layer enforces
-- size/type limits and RBAC before anything reaches this table.
create table if not exists public.student_uploads (
  student_id uuid primary key references public.students(id) on delete cascade,
  file_name text not null check (char_length(file_name) between 1 and 100),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf')),
  size integer not null check (size between 1 and 2097152),
  content_base64 text not null,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes and timestamps
-- ---------------------------------------------------------------------------
create index if not exists idx_students_created_by on public.students(created_by);
create index if not exists idx_students_name on public.students(name);
create index if not exists idx_students_course on public.students(course);
create index if not exists idx_students_marks on public.students(marks);
create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_messages_created_at on public.contact_messages(created_at desc);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_students_updated_at on public.students;
create trigger trg_students_updated_at before update on public.students
  for each row execute function public.set_updated_at();

drop trigger if exists trg_settings_updated_at on public.settings;
create trigger trg_settings_updated_at before update on public.settings
  for each row execute function public.set_updated_at();

drop trigger if exists trg_student_uploads_updated_at on public.student_uploads;
create trigger trg_student_uploads_updated_at before update on public.student_uploads
  for each row execute function public.set_updated_at();

-- Security-definer helper avoids recursive RLS checks on profiles.
create or replace function public.is_admin()
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.is_active = true
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Public directory view: deliberately exposes ONLY name and roll number.
-- ---------------------------------------------------------------------------
create or replace view public.public_students
with (security_barrier = true) as
  select name, roll_number from public.students;

grant select on public.public_students to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.students enable row level security;
alter table public.student_uploads enable row level security;
alter table public.settings enable row level security;
alter table public.contact_messages enable row level security;

-- Profiles: users see their own profile; admins see all.
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_admin_insert" on public.profiles;
create policy "profiles_admin_insert" on public.profiles
  for insert to authenticated with check (public.is_admin());

drop policy if exists "profiles_admin_update" on public.profiles;
create policy "profiles_admin_update" on public.profiles
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "profiles_admin_delete" on public.profiles;
create policy "profiles_admin_delete" on public.profiles
  for delete to authenticated using (public.is_admin());

-- Students: teachers see/manage their own rows; admins see/manage all. The
-- backend applies finer permission flags in addition to these policies.
drop policy if exists "students_select_own_or_admin" on public.students;
create policy "students_select_own_or_admin" on public.students
  for select to authenticated
  using (public.is_admin() or created_by = auth.uid());

drop policy if exists "students_insert_own_or_admin" on public.students;
create policy "students_insert_own_or_admin" on public.students
  for insert to authenticated
  with check (auth.uid() is not null and (created_by = auth.uid() or public.is_admin()));

drop policy if exists "students_update_own_or_admin" on public.students;
create policy "students_update_own_or_admin" on public.students
  for update to authenticated
  using (public.is_admin() or created_by = auth.uid())
  with check (public.is_admin() or created_by = auth.uid());

drop policy if exists "students_delete_own_or_admin" on public.students;
create policy "students_delete_own_or_admin" on public.students
  for delete to authenticated
  using (public.is_admin() or created_by = auth.uid());

-- Uploads follow the same ownership rule as the student they belong to. Public
-- visitors have no policy at all, so photos/PDFs are never exposed directly
-- through PostgREST; only the authenticated Express API streams them.
drop policy if exists "uploads_select_own_or_admin" on public.student_uploads;
create policy "uploads_select_own_or_admin" on public.student_uploads
  for select to authenticated
  using (
    exists (
      select 1 from public.students s
      where s.id = student_id and (public.is_admin() or s.created_by = auth.uid())
    )
  );

drop policy if exists "uploads_insert_own_or_admin" on public.student_uploads;
create policy "uploads_insert_own_or_admin" on public.student_uploads
  for insert to authenticated
  with check (
    exists (
      select 1 from public.students s
      where s.id = student_id and (public.is_admin() or s.created_by = auth.uid())
    )
  );

drop policy if exists "uploads_update_own_or_admin" on public.student_uploads;
create policy "uploads_update_own_or_admin" on public.student_uploads
  for update to authenticated
  using (
    exists (
      select 1 from public.students s
      where s.id = student_id and (public.is_admin() or s.created_by = auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.students s
      where s.id = student_id and (public.is_admin() or s.created_by = auth.uid())
    )
  );

drop policy if exists "uploads_delete_own_or_admin" on public.student_uploads;
create policy "uploads_delete_own_or_admin" on public.student_uploads
  for delete to authenticated
  using (
    exists (
      select 1 from public.students s
      where s.id = student_id and (public.is_admin() or s.created_by = auth.uid())
    )
  );

-- Settings: readable by everyone, writable by admins only.
drop policy if exists "settings_select_all" on public.settings;
create policy "settings_select_all" on public.settings
  for select to anon, authenticated using (true);

drop policy if exists "settings_admin_update" on public.settings;
create policy "settings_admin_update" on public.settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "settings_admin_insert" on public.settings;
create policy "settings_admin_insert" on public.settings
  for insert to authenticated with check (public.is_admin());

-- Contact messages: anyone may submit, only admins may read/delete.
drop policy if exists "messages_insert_public" on public.contact_messages;
create policy "messages_insert_public" on public.contact_messages
  for insert to anon, authenticated with check (true);

drop policy if exists "messages_admin_select" on public.contact_messages;
create policy "messages_admin_select" on public.contact_messages
  for select to authenticated using (public.is_admin());

drop policy if exists "messages_admin_update" on public.contact_messages;
create policy "messages_admin_update" on public.contact_messages
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "messages_admin_delete" on public.contact_messages;
create policy "messages_admin_delete" on public.contact_messages
  for delete to authenticated using (public.is_admin());

-- Grants (Supabase usually provides these; explicit for reproducibility).
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.students to authenticated;
grant select, insert, update, delete on public.student_uploads to authenticated;
revoke all on public.student_uploads from anon;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update on public.settings to anon, authenticated;
grant insert on public.contact_messages to anon, authenticated;
grant select, update, delete on public.contact_messages to authenticated;
