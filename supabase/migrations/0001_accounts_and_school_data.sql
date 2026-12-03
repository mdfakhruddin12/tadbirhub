-- ============================================================
-- TadbirHub: accounts, schools and school data on Supabase.
--
-- Tables
--   schools         one row per school (join code for teachers)
--   profiles        one row per signed-up user (role, link to a teacher)
--   school_data     the school's timetable data (Store.s without rph/rpt/gcs)
--   rph, rpt, gc_submissions   records teachers write themselves
--
-- Sign-up flow: the client calls supabase.auth.signUp() with
--   options.data.signup = { kind: 'register', schoolName, type, name }
--                       | { kind: 'join', code, name, teacherId }
-- then, once signed in, calls rpc('complete_signup') which creates the
-- school / profile. Profiles and schools are never inserted directly.
-- ============================================================

-- ---------- tables ----------
create table public.schools (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  type       text not null check (type in ('rendah', 'menengah')),
  join_code  text not null unique,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  school_id       uuid not null references public.schools (id) on delete cascade,
  name            text not null check (length(trim(name)) > 0),
  email           text not null,
  role            text not null check (role in ('gb', 'pengetua', 'gpk', 'guru')),
  gpk_title       text not null default '',
  teacher_id      text,                      -- id of a teacher inside school_data.data.teachers
  pengurus_jadual boolean not null default false,
  pj_by           text,
  pj_at           timestamptz,
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);
create index profiles_school_idx on public.profiles (school_id);
create unique index profiles_teacher_once on public.profiles (school_id, teacher_id) where teacher_id is not null;

create table public.school_data (
  school_id  uuid primary key references public.schools (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

create table public.rph (
  id         text primary key,
  school_id  uuid not null references public.schools (id) on delete cascade,
  teacher_id text not null,
  status     text not null check (status in ('draf', 'hantar', 'disemak', 'pembetulan')),
  date       date,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
create index rph_school_teacher_idx on public.rph (school_id, teacher_id);
create index rph_school_date_idx on public.rph (school_id, date);

create table public.rpt (
  id         text primary key,
  school_id  uuid not null references public.schools (id) on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
create index rpt_school_idx on public.rpt (school_id);

create table public.gc_submissions (
  id         text primary key,
  school_id  uuid not null references public.schools (id) on delete cascade,
  teacher_id text,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
create index gc_submissions_school_idx on public.gc_submissions (school_id);

-- ---------- who am I (security definer: reads profiles without RLS) ----------
create function public.my_school() returns uuid
language sql stable security definer set search_path = public as $$
  select school_id from profiles where id = auth.uid() and active
$$;
create function public.my_teacher() returns text
language sql stable security definer set search_path = public as $$
  select teacher_id from profiles where id = auth.uid() and active
$$;
create function public.is_ketua() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('gb', 'pengetua') from profiles where id = auth.uid() and active), false)
$$;
create function public.is_pentadbir() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('gb', 'pengetua', 'gpk') from profiles where id = auth.uid() and active), false)
$$;
create function public.can_schedule() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('gb', 'pengetua', 'gpk') or pengurus_jadual from profiles where id = auth.uid() and active), false)
$$;

-- 6-character join code from an unambiguous alphabet, using random UUID bytes.
create function public.gen_join_code() returns text
language plpgsql volatile set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea; c text;
begin
  loop
    b := uuid_send(gen_random_uuid());
    c := '';
    for i in 0..5 loop
      c := c || substr(alphabet, 1 + (get_byte(b, i) % 32), 1);
    end loop;
    exit when not exists (select 1 from schools where join_code = c);
  end loop;
  return c;
end $$;

-- ---------- guards ----------
-- Profiles: only a Guru holds Pengurus Jadual; a school keeps at least one active ketua;
-- school_id never moves. pengurus_jadual itself can only change inside the PJ functions.
create function public.profiles_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.school_id := old.school_id;
  if new.pengurus_jadual is distinct from old.pengurus_jadual and coalesce(current_setting('app.pj_change', true), '') <> 'on' then
    raise exception 'Guna butang Lantik / Tukar / Batal dalam kad Pengurus Jadual.';
  end if;
  if new.role <> 'guru' and new.pengurus_jadual then
    new.pengurus_jadual := false; new.pj_by := null; new.pj_at := null;
  end if;
  if new.role <> 'gpk' then new.gpk_title := ''; end if;
  if old.role in ('gb', 'pengetua') and old.active
     and not (new.role in ('gb', 'pengetua') and new.active)
     and not exists (select 1 from profiles p where p.school_id = old.school_id and p.id <> old.id and p.active and p.role in ('gb', 'pengetua')) then
    raise exception 'Sekolah mesti ada sekurang-kurangnya seorang Guru Besar / Pengetua yang aktif.';
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles for each row execute function public.profiles_guard();

-- RPH: the status column always follows data.status. A teacher may only write draf/hantar
-- and cannot change an RPH that is already disemak. teacher_id never changes.
create function public.rph_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.status := coalesce(new.data ->> 'status', new.status);
  new.date := nullif(new.data ->> 'date', '')::date;
  new.updated_at := now(); new.updated_by := auth.uid();
  if tg_op = 'UPDATE' then
    new.teacher_id := old.teacher_id; new.school_id := old.school_id;
  end if;
  if not public.is_pentadbir() then
    if tg_op = 'UPDATE' and old.status = 'disemak' then
      raise exception 'RPH ini sudah disemak dan dikunci.';
    end if;
    if new.status not in ('draf', 'hantar') then
      raise exception 'Hanya pentadbir boleh menyemak RPH.';
    end if;
  end if;
  return new;
end $$;
create trigger rph_guard before insert or update on public.rph for each row execute function public.rph_guard();

create function public.stamp_row() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now(); new.updated_by := auth.uid();
  return new;
end $$;
create trigger school_data_stamp before insert or update on public.school_data for each row execute function public.stamp_row();
create trigger rpt_stamp before insert or update on public.rpt for each row execute function public.stamp_row();
create trigger gc_submissions_stamp before insert or update on public.gc_submissions for each row execute function public.stamp_row();

-- ---------- row level security ----------
alter table public.schools enable row level security;
alter table public.profiles enable row level security;
alter table public.school_data enable row level security;
alter table public.rph enable row level security;
alter table public.rpt enable row level security;
alter table public.gc_submissions enable row level security;

create policy schools_read on public.schools for select to authenticated using (id = public.my_school());
create policy schools_ketua_update on public.schools for update to authenticated
  using (id = public.my_school() and public.is_ketua()) with check (id = public.my_school());

create policy profiles_read on public.profiles for select to authenticated using (school_id = public.my_school());
create policy profiles_ketua_update on public.profiles for update to authenticated
  using (school_id = public.my_school() and public.is_ketua()) with check (school_id = public.my_school());

create policy school_data_read on public.school_data for select to authenticated using (school_id = public.my_school());
create policy school_data_insert on public.school_data for insert to authenticated
  with check (school_id = public.my_school() and public.can_schedule());
create policy school_data_update on public.school_data for update to authenticated
  using (school_id = public.my_school() and public.can_schedule()) with check (school_id = public.my_school());

create policy rph_read on public.rph for select to authenticated
  using (school_id = public.my_school() and (public.is_pentadbir() or teacher_id = public.my_teacher()));
-- Upsert also checks the insert policy, so pentadbir (who review other teachers' RPH) pass it too.
create policy rph_insert on public.rph for insert to authenticated
  with check (school_id = public.my_school() and (teacher_id = public.my_teacher() or public.is_pentadbir()));
create policy rph_update on public.rph for update to authenticated
  using (school_id = public.my_school() and (teacher_id = public.my_teacher() or public.is_pentadbir()))
  with check (school_id = public.my_school());
create policy rph_delete on public.rph for delete to authenticated
  using (school_id = public.my_school() and public.can_schedule());

create policy rpt_read on public.rpt for select to authenticated using (school_id = public.my_school());
create policy rpt_insert on public.rpt for insert to authenticated with check (school_id = public.my_school());
create policy rpt_update on public.rpt for update to authenticated
  using (school_id = public.my_school()) with check (school_id = public.my_school());
create policy rpt_delete on public.rpt for delete to authenticated
  using (school_id = public.my_school() and public.can_schedule());

create policy gc_read on public.gc_submissions for select to authenticated using (school_id = public.my_school());
create policy gc_insert on public.gc_submissions for insert to authenticated
  with check (school_id = public.my_school() and (teacher_id is null or teacher_id = public.my_teacher() or public.is_pentadbir()));
create policy gc_update on public.gc_submissions for update to authenticated
  using (school_id = public.my_school() and (teacher_id is null or teacher_id = public.my_teacher() or public.is_pentadbir()))
  with check (school_id = public.my_school());
create policy gc_delete on public.gc_submissions for delete to authenticated
  using (school_id = public.my_school() and public.can_schedule());

-- Column privileges: ketua edits only these columns directly; the rest goes through functions.
revoke all on public.schools, public.profiles, public.school_data, public.rph, public.rpt, public.gc_submissions from anon;
revoke insert, update, delete on public.schools, public.profiles from authenticated;
grant update (name) on public.schools to authenticated;
grant update (name, role, gpk_title, teacher_id, active) on public.profiles to authenticated;

-- ---------- functions called by the app ----------
-- Before sign-up: look up a school by join code (shows the teacher names to pick from).
create function public.school_by_code(p_code text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'school', json_build_object('id', s.id, 'name', s.name, 'type', s.type),
    'teachers', coalesce((
      select json_agg(json_build_object(
               'id', t ->> 'id', 'name', t ->> 'name',
               'taken', exists (select 1 from profiles p where p.school_id = s.id and p.teacher_id = t ->> 'id'))
             order by t ->> 'name')
      from school_data d, jsonb_array_elements(coalesce(d.data -> 'teachers', '[]'::jsonb)) t
      where d.school_id = s.id), '[]'::json))
  from schools s
  where s.join_code = upper(trim(p_code))
$$;

-- After the first sign-in: create the school (register) or the teacher profile (join).
create function public.complete_signup() returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_meta jsonb; v_email text;
  v_school schools; v_prof profiles;
  v_teacher text;
begin
  if v_uid is null then raise exception 'Sila log masuk.'; end if;
  select * into v_prof from profiles where id = v_uid;
  if found then return v_prof; end if;

  select raw_user_meta_data -> 'signup', email into v_meta, v_email from auth.users where id = v_uid;
  if v_meta is null then raise exception 'Akaun ini belum didaftarkan kepada mana-mana sekolah.'; end if;

  if v_meta ->> 'kind' = 'register' then
    insert into schools (name, type, join_code)
      values (trim(v_meta ->> 'schoolName'), v_meta ->> 'type', gen_join_code())
      returning * into v_school;
    insert into school_data (school_id) values (v_school.id);
    insert into profiles (id, school_id, name, email, role)
      values (v_uid, v_school.id, trim(v_meta ->> 'name'), v_email, case when v_school.type = 'rendah' then 'gb' else 'pengetua' end)
      returning * into v_prof;
  elsif v_meta ->> 'kind' = 'join' then
    select * into v_school from schools where join_code = upper(trim(v_meta ->> 'code'));
    if not found then raise exception 'Kod sekolah tidak dijumpai.'; end if;
    v_teacher := nullif(v_meta ->> 'teacherId', '');
    if v_teacher is not null and exists (select 1 from profiles where school_id = v_school.id and teacher_id = v_teacher) then
      raise exception 'Nama guru ini sudah ada akaun. Hubungi pentadbir.';
    end if;
    insert into profiles (id, school_id, name, email, role, teacher_id)
      values (v_uid, v_school.id, trim(v_meta ->> 'name'), v_email, 'guru', v_teacher)
      returning * into v_prof;
  else
    raise exception 'Jenis pendaftaran tidak sah.';
  end if;
  return v_prof;
end $$;

create function public.regen_join_code() returns text
language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if not public.is_ketua() then raise exception 'Hanya Guru Besar / Pengetua boleh menjana kod baharu.'; end if;
  update schools set join_code = gen_join_code() where id = public.my_school() returning join_code into v_code;
  return v_code;
end $$;

-- Pengurus Jadual: appointed, changed or cancelled by Guru Besar / Pengetua only.
create function public.pj_target(p_user uuid) returns profiles
language plpgsql security definer set search_path = public as $$
declare v profiles;
begin
  if not public.is_ketua() then raise exception 'Hanya Guru Besar / Pengetua sekolah ini boleh membuat perubahan ini.'; end if;
  select * into v from profiles where id = p_user and school_id = public.my_school();
  if not found then raise exception 'Pengguna tidak dijumpai.'; end if;
  return v;
end $$;

create function public.appoint_pj(p_user uuid) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare v profiles; v_by text;
begin
  v := public.pj_target(p_user);
  if v.role <> 'guru' then raise exception 'Hanya guru boleh dilantik sebagai Pengurus Jadual. GPK dan pentadbir sudah ada akses jadual.'; end if;
  if not v.active then raise exception 'Akaun ini tidak aktif.'; end if;
  if v.pengurus_jadual then raise exception '% sudah menjadi Pengurus Jadual.', v.name; end if;
  select name into v_by from profiles where id = auth.uid();
  perform set_config('app.pj_change', 'on', true);
  update profiles set pengurus_jadual = true, pj_by = v_by, pj_at = now() where id = p_user returning * into v;
  perform set_config('app.pj_change', '', true);
  return v;
end $$;

create function public.revoke_pj(p_user uuid) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare v profiles;
begin
  v := public.pj_target(p_user);
  perform set_config('app.pj_change', 'on', true);
  update profiles set pengurus_jadual = false, pj_by = null, pj_at = null where id = p_user returning * into v;
  perform set_config('app.pj_change', '', true);
  return v;
end $$;

create function public.change_pj(p_from uuid, p_to uuid) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare f profiles; t profiles; v_by text;
begin
  f := public.pj_target(p_from);
  t := public.pj_target(p_to);
  if not f.pengurus_jadual then raise exception '% bukan Pengurus Jadual.', f.name; end if;
  if t.role <> 'guru' or not t.active then raise exception 'Pengganti mesti guru yang aktif.'; end if;
  if t.pengurus_jadual then raise exception '% sudah menjadi Pengurus Jadual.', t.name; end if;
  select name into v_by from profiles where id = auth.uid();
  perform set_config('app.pj_change', 'on', true);
  update profiles set pengurus_jadual = false, pj_by = null, pj_at = null where id = p_from;
  update profiles set pengurus_jadual = true, pj_by = v_by, pj_at = now() where id = p_to returning * into t;
  perform set_config('app.pj_change', '', true);
  return t;
end $$;

-- ---------- function privileges ----------
-- Supabase grants EXECUTE to anon and authenticated by default: take it all back, then allow only what the app calls.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.school_by_code(text) to anon, authenticated;
grant execute on function public.complete_signup(), public.regen_join_code(),
  public.appoint_pj(uuid), public.revoke_pj(uuid), public.change_pj(uuid, uuid),
  public.my_school(), public.my_teacher(), public.is_ketua(), public.is_pentadbir(), public.can_schedule()
  to authenticated;
