-- Relief approval: relief prepared by the Pengurus Jadual reaches teachers only
-- after a Pentadbir (GB / Pengetua / GPK) approves it.
--
-- Relief records live in school_data.data.reliefs (JSON). Each record has
-- approval = 'draft' | 'pending' | 'rejected' | 'approved'; records made before
-- this migration have no field and count as approved.
--
-- Guard: a non-Pentadbir save may keep approved records exactly as they were
-- or drop them, but may not add or change one. So only a Pentadbir can approve.

create or replace function public.relief_approval_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  bad int;
begin
  if auth.uid() is null or public.is_pentadbir() then
    return new; -- dashboard / service role, or a Pentadbir
  end if;
  select count(*) into bad
  from jsonb_array_elements(coalesce(new.data -> 'reliefs', '[]'::jsonb)) n
  where coalesce(n ->> 'approval', 'approved') = 'approved'
    and not exists (
      select 1
      from jsonb_array_elements(case when tg_op = 'UPDATE' then coalesce(old.data -> 'reliefs', '[]'::jsonb) else '[]'::jsonb end) o
      where o = n
    );
  if bad > 0 then
    raise exception 'Hanya pentadbir (Guru Besar / Pengetua / GPK) boleh meluluskan relief.' using errcode = '42501';
  end if;
  return new;
end $$;

revoke all on function public.relief_approval_guard() from public, anon, authenticated;

drop trigger if exists school_data_relief_guard on public.school_data;
create trigger school_data_relief_guard
  before insert or update on public.school_data
  for each row execute function public.relief_approval_guard();
