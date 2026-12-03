-- TadbirHub: PPKI matters belong to GPK Pendidikan Khas only.
-- Guru Besar / Pengetua can still OPEN Jadual PPKI (read-only), but no longer edit it or manage the team.
-- Edit:   GPK Pendidikan Khas + the one Penyelaras Jadual PPKI.
-- Manage: GPK Pendidikan Khas.

create or replace function public.can_edit_ppki() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (role = 'gpk' and gpk_title = 'GPK Pendidikan Khas') or (ppki and ppki_incharge)
                   from profiles where id = auth.uid() and active), false)
$$;
create or replace function public.can_manage_ppki() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_gpk_ppki()
$$;

create or replace function public.ppki_target(p_user uuid) returns profiles
language plpgsql security definer set search_path = public as $$
declare v profiles;
begin
  if not public.can_manage_ppki() then raise exception 'Hanya GPK Pendidikan Khas boleh mengurus pasukan PPKI.'; end if;
  select * into v from profiles where id = p_user and school_id = public.my_school();
  if not found then raise exception 'Pengguna tidak dijumpai.'; end if;
  return v;
end $$;

create or replace function public.set_ppki_member(p_user uuid, p_on boolean) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare v profiles;
begin
  v := public.ppki_target(p_user);
  if p_on and v.role <> 'guru' then raise exception 'Hanya guru ditanda sebagai ahli PPKI.'; end if;
  perform set_config('app.ppki_change', 'on', true);
  if p_on then
    update profiles set ppki = true where id = p_user returning * into v;
  else
    update profiles set ppki = false, ppki_incharge = false, ppki_by = null, ppki_at = null where id = p_user returning * into v;
  end if;
  perform set_config('app.ppki_change', '', true);
  return v;
end $$;

create or replace function public.clear_ppki_incharge() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_ppki() then raise exception 'Hanya GPK Pendidikan Khas boleh mengurus pasukan PPKI.'; end if;
  perform set_config('app.ppki_change', 'on', true);
  update profiles set ppki_incharge = false, ppki_by = null, ppki_at = null where school_id = public.my_school() and ppki_incharge;
  perform set_config('app.ppki_change', '', true);
end $$;

-- create or replace keeps grants, but re-assert the intended ones.
revoke execute on function public.ppki_target(uuid) from public, anon, authenticated;
grant execute on function public.can_edit_ppki(), public.can_manage_ppki(), public.set_ppki_member(uuid, boolean), public.clear_ppki_incharge() to authenticated;
revoke execute on function public.can_edit_ppki(), public.can_manage_ppki(), public.set_ppki_member(uuid, boolean), public.clear_ppki_incharge() from public, anon;
