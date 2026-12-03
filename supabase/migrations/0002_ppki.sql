-- TadbirHub: Jadual PPKI (Program Pendidikan Khas Integrasi).
-- Who can open it:   Guru Besar / Pengetua, GPK Pendidikan Khas, teachers marked PPKI.
-- Who can edit it:   Guru Besar / Pengetua, GPK Pendidikan Khas, and ONE Penyelaras Jadual PPKI.
-- Who manages team:  GPK Pendidikan Khas (Guru Besar / Pengetua as fallback).
-- PPKI flags change only through the RPCs below (profiles_guard blocks direct edits).

alter table public.profiles
  add column ppki boolean not null default false,
  add column ppki_incharge boolean not null default false,
  add column ppki_by text,
  add column ppki_at timestamptz;
create unique index profiles_one_ppki_incharge on public.profiles (school_id) where ppki_incharge;

create table public.ppki_data (
  school_id uuid primary key references public.schools (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
create trigger ppki_data_stamp before insert or update on public.ppki_data for each row execute function public.stamp_row();

-- ---------- helpers ----------
create function public.is_gpk_ppki() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'gpk' and gpk_title = 'GPK Pendidikan Khas' from profiles where id = auth.uid() and active), false)
$$;
create function public.can_view_ppki() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('gb', 'pengetua') or (role = 'gpk' and gpk_title = 'GPK Pendidikan Khas') or ppki
                   from profiles where id = auth.uid() and active), false)
$$;
create function public.can_edit_ppki() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('gb', 'pengetua') or (role = 'gpk' and gpk_title = 'GPK Pendidikan Khas') or (ppki and ppki_incharge)
                   from profiles where id = auth.uid() and active), false)
$$;
create function public.can_manage_ppki() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_ketua() or public.is_gpk_ppki()
$$;
create function public.ppki_access() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('view', public.can_view_ppki(), 'edit', public.can_edit_ppki(), 'manage', public.can_manage_ppki(), 'school', public.my_school())
$$;

-- ---------- guard: PPKI flags only through the RPCs; only an active PPKI guru can be in charge ----------
create or replace function public.profiles_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.school_id := old.school_id;
  if new.pengurus_jadual is distinct from old.pengurus_jadual and coalesce(current_setting('app.pj_change', true), '') <> 'on' then
    raise exception 'Guna butang Lantik / Tukar / Batal dalam kad Pengurus Jadual.';
  end if;
  if (new.ppki is distinct from old.ppki or new.ppki_incharge is distinct from old.ppki_incharge)
     and coalesce(current_setting('app.ppki_change', true), '') <> 'on' then
    raise exception 'Guna kad Pasukan PPKI untuk menukar ahli atau penyelaras PPKI.';
  end if;
  if new.role <> 'guru' and new.pengurus_jadual then new.pengurus_jadual := false; new.pj_by := null; new.pj_at := null; end if;
  if new.role <> 'gpk' then new.gpk_title := ''; end if;
  if new.ppki_incharge and (new.role <> 'guru' or not new.ppki or not new.active) then
    new.ppki_incharge := false; new.ppki_by := null; new.ppki_at := null;
  end if;
  if old.role in ('gb','pengetua') and old.active and not (new.role in ('gb','pengetua') and new.active)
     and not exists (select 1 from profiles p where p.school_id = old.school_id and p.id <> old.id and p.active and p.role in ('gb','pengetua')) then
    raise exception 'Sekolah mesti ada sekurang-kurangnya seorang Guru Besar / Pengetua yang aktif.';
  end if;
  return new;
end $$;

-- ---------- RLS ----------
alter table public.ppki_data enable row level security;
create policy ppki_read on public.ppki_data for select to authenticated
  using (school_id = public.my_school() and public.can_view_ppki());
create policy ppki_insert on public.ppki_data for insert to authenticated
  with check (school_id = public.my_school() and public.can_edit_ppki());
create policy ppki_update on public.ppki_data for update to authenticated
  using (school_id = public.my_school() and public.can_edit_ppki())
  with check (school_id = public.my_school() and public.can_edit_ppki());
revoke all on public.ppki_data from anon, authenticated;
grant select, insert, update on public.ppki_data to authenticated;

-- ---------- RPCs ----------
create function public.ppki_target(p_user uuid) returns profiles
language plpgsql security definer set search_path = public as $$
declare v profiles;
begin
  if not public.can_manage_ppki() then raise exception 'Hanya GPK Pendidikan Khas atau Guru Besar / Pengetua boleh mengurus pasukan PPKI.'; end if;
  select * into v from profiles where id = p_user and school_id = public.my_school();
  if not found then raise exception 'Pengguna tidak dijumpai.'; end if;
  return v;
end $$;

-- Add or remove a teacher from the PPKI team. Removing also ends their in-charge post.
create function public.set_ppki_member(p_user uuid, p_on boolean) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare v profiles;
begin
  v := public.ppki_target(p_user);
  if p_on and v.role <> 'guru' then raise exception 'Hanya guru ditanda sebagai ahli PPKI. GB / Pengetua dan GPK Pendidikan Khas sudah ada akses.'; end if;
  perform set_config('app.ppki_change', 'on', true);
  if p_on then
    update profiles set ppki = true where id = p_user returning * into v;
  else
    update profiles set ppki = false, ppki_incharge = false, ppki_by = null, ppki_at = null where id = p_user returning * into v;
  end if;
  perform set_config('app.ppki_change', '', true);
  return v;
end $$;

-- Make one PPKI teacher the Penyelaras Jadual PPKI (replaces the current one).
create function public.set_ppki_incharge(p_user uuid) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare v profiles; v_by text;
begin
  v := public.ppki_target(p_user);
  if v.role <> 'guru' or not v.ppki then raise exception 'Penyelaras mesti guru dalam pasukan PPKI.'; end if;
  if not v.active then raise exception 'Akaun ini tidak aktif.'; end if;
  select name into v_by from profiles where id = auth.uid();
  perform set_config('app.ppki_change', 'on', true);
  update profiles set ppki_incharge = false, ppki_by = null, ppki_at = null
    where school_id = v.school_id and ppki_incharge and id <> p_user;
  update profiles set ppki_incharge = true, ppki_by = v_by, ppki_at = now() where id = p_user returning * into v;
  perform set_config('app.ppki_change', '', true);
  return v;
end $$;

create function public.clear_ppki_incharge() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_ppki() then raise exception 'Hanya GPK Pendidikan Khas atau Guru Besar / Pengetua boleh mengurus pasukan PPKI.'; end if;
  perform set_config('app.ppki_change', 'on', true);
  update profiles set ppki_incharge = false, ppki_by = null, ppki_at = null where school_id = public.my_school() and ppki_incharge;
  perform set_config('app.ppki_change', '', true);
end $$;

revoke execute on function public.is_gpk_ppki(), public.can_view_ppki(), public.can_edit_ppki(), public.can_manage_ppki(),
  public.ppki_access(), public.ppki_target(uuid), public.set_ppki_member(uuid, boolean), public.set_ppki_incharge(uuid),
  public.clear_ppki_incharge() from public, anon, authenticated;
grant execute on function public.is_gpk_ppki(), public.can_view_ppki(), public.can_edit_ppki(), public.can_manage_ppki(),
  public.ppki_access(), public.set_ppki_member(uuid, boolean), public.set_ppki_incharge(uuid), public.clear_ppki_incharge() to authenticated;
