-- Leave approval replaces relief approval (0004 / 0005).
--
-- Teachers apply for leave; a Pentadbir (GB / Pengetua / GPK) approves it;
-- only then does the absence need relief. Absences live in
-- school_data.data.absences (JSON) with
--   approval = 'pending' | 'approved' | 'rejected'   (no field = approved, older data)
--   requestedBy = auth user id when a teacher applied through submit_leave
--
-- Teachers cannot write school_data, so they use submit_leave / cancel_leave.
-- Trigger absence_approval_guard:
--   * keeps teachers' pending requests when someone saves an older copy
--     (only cancel_leave may remove one; a Pentadbir rejects instead)
--   * non-Pentadbir: keeps a Pentadbir's approval when an older copy is saved,
--     and refuses approved absences that are new or changed.

drop trigger if exists school_data_relief_guard on public.school_data;
drop function if exists public.relief_approval_guard();

create or replace function public.absence_approval_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  bad int;
  meta constant text[] := array['approval', 'decidedBy', 'decidedAt', 'decisionNote'];
begin
  if auth.uid() is null then
    return new; -- dashboard / service role
  end if;

  if tg_op = 'UPDATE' then
    -- 1. teachers' pending requests survive saves of an older copy
    if coalesce(current_setting('app.leave_change', true), '') <> 'on' then
      new.data := jsonb_set(new.data, '{absences}', coalesce(new.data -> 'absences', '[]'::jsonb) || coalesce((
        select jsonb_agg(o)
        from jsonb_array_elements(coalesce(old.data -> 'absences', '[]'::jsonb)) o
        where o ? 'requestedBy' and o ->> 'approval' = 'pending'
          and not exists (select 1 from jsonb_array_elements(coalesce(new.data -> 'absences', '[]'::jsonb)) n where n ->> 'id' = o ->> 'id')
          and exists (select 1 from jsonb_array_elements(coalesce(new.data -> 'teachers', '[]'::jsonb)) t where t ->> 'id' = o ->> 'teacherId')
      ), '[]'::jsonb));
    end if;

    -- 2. non-Pentadbir saving an older copy keeps a Pentadbir's approval
    if not public.is_pentadbir() then
      new.data := jsonb_set(new.data, '{absences}', coalesce((
        select jsonb_agg(coalesce(kept.o, n) order by ord)
        from jsonb_array_elements(coalesce(new.data -> 'absences', '[]'::jsonb)) with ordinality as x(n, ord)
        left join lateral (
          select o
          from jsonb_array_elements(coalesce(old.data -> 'absences', '[]'::jsonb)) o
          where o ->> 'id' = n ->> 'id'
            and coalesce(o ->> 'approval', 'approved') = 'approved'
            and n ->> 'approval' = 'pending'
            and (o - meta) = (n - meta)
          limit 1
        ) kept on true
      ), '[]'::jsonb));
    end if;
  end if;

  if public.is_pentadbir() then
    return new;
  end if;

  -- 3. only a Pentadbir may approve
  select count(*) into bad
  from jsonb_array_elements(coalesce(new.data -> 'absences', '[]'::jsonb)) n
  where coalesce(n ->> 'approval', 'approved') = 'approved'
    and not exists (
      select 1
      from jsonb_array_elements(case when tg_op = 'UPDATE' then coalesce(old.data -> 'absences', '[]'::jsonb) else '[]'::jsonb end) o
      where o = n
    );
  if bad > 0 then
    raise exception 'Hanya pentadbir (Guru Besar / Pengetua / GPK) boleh meluluskan ketidakhadiran.' using errcode = '42501';
  end if;
  return new;
end $$;

revoke all on function public.absence_approval_guard() from public, anon, authenticated;

drop trigger if exists school_data_absence_guard on public.school_data;
create trigger school_data_absence_guard
  before insert or update on public.school_data
  for each row execute function public.absence_approval_guard();

-- Teacher applies for leave for their own name.
create or replace function public.submit_leave(
  p_date date, p_date_to date, p_from int, p_to int, p_reason text, p_note text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_school uuid := public.my_school();
  v_teacher text := public.my_teacher();
  v_pending int;
  rec jsonb;
begin
  if auth.uid() is null or v_school is null then raise exception 'Sila log masuk.'; end if;
  if v_teacher is null then raise exception 'Akaun anda belum dipautkan kepada nama guru.'; end if;
  if p_date is null then raise exception 'Tarikh diperlukan.'; end if;
  if p_date < current_date - 60 or p_date > current_date + 365 then raise exception 'Tarikh di luar julat (60 hari lalu hingga setahun akan datang).'; end if;
  if p_date_to is not null and (p_date_to < p_date or p_date_to > p_date + 120) then raise exception '"Hingga tarikh" tidak sah.'; end if;
  if (p_from is not null and (p_from < 0 or p_from > 50)) or (p_to is not null and (p_to < 0 or p_to > 50))
     or (p_from is not null and p_to is not null and p_to < p_from) then raise exception 'Waktu tidak sah.'; end if;
  if p_reason is null or p_reason not in ('MC', 'Cuti Rehat', 'Cuti Kecemasan', 'Kursus / Bengkel', 'Urusan Rasmi', 'Cuti Bersalin', 'Lain-lain') then
    raise exception 'Sebab tidak sah.';
  end if;
  if length(coalesce(p_note, '')) > 300 then raise exception 'Catatan terlalu panjang (had 300 aksara).'; end if;

  perform 1 from school_data d, jsonb_array_elements(coalesce(d.data -> 'teachers', '[]'::jsonb)) t
    where d.school_id = v_school and t ->> 'id' = v_teacher;
  if not found then raise exception 'Nama guru anda tiada dalam data sekolah.'; end if;

  select count(*) into v_pending from school_data d, jsonb_array_elements(coalesce(d.data -> 'absences', '[]'::jsonb)) a
    where d.school_id = v_school and a ->> 'requestedBy' = auth.uid()::text and a ->> 'approval' = 'pending';
  if v_pending >= 20 then raise exception 'Terlalu banyak permohonan belum diproses.'; end if;

  rec := jsonb_build_object(
    'id', 'a' || substr(md5(random()::text || clock_timestamp()::text), 1, 12),
    'teacherId', v_teacher, 'date', to_char(p_date, 'YYYY-MM-DD'),
    'dateTo', case when p_date_to is null or p_date_to = p_date then null else to_char(p_date_to, 'YYYY-MM-DD') end,
    'from', p_from, 'to', p_to, 'reason', p_reason, 'note', btrim(coalesce(p_note, '')),
    'approval', 'pending', 'requestedBy', auth.uid()::text, 'requestedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));

  update school_data set data = jsonb_set(data, '{absences}', coalesce(data -> 'absences', '[]'::jsonb) || jsonb_build_array(rec))
    where school_id = v_school;
  if not found then raise exception 'Data sekolah belum disediakan.'; end if;
  return rec;
end $$;

-- Teacher withdraws their own request while it is still pending.
create or replace function public.cancel_leave(p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_school uuid := public.my_school();
  n_before int; n_after int;
begin
  if auth.uid() is null or v_school is null then raise exception 'Sila log masuk.'; end if;
  perform set_config('app.leave_change', 'on', true);
  select jsonb_array_length(coalesce(data -> 'absences', '[]'::jsonb)) into n_before from school_data where school_id = v_school;
  update school_data set data = jsonb_set(data, '{absences}', coalesce((
      select jsonb_agg(e) from jsonb_array_elements(coalesce(data -> 'absences', '[]'::jsonb)) e
      where not (e ->> 'id' = p_id and e ->> 'requestedBy' = auth.uid()::text and e ->> 'approval' = 'pending')
    ), '[]'::jsonb))
    where school_id = v_school
    returning jsonb_array_length(data -> 'absences') into n_after;
  perform set_config('app.leave_change', 'off', true);
  if n_after is null or n_after = n_before then raise exception 'Permohonan tidak dijumpai atau sudah diproses.'; end if;
end $$;

revoke all on function public.submit_leave(date, date, int, int, text, text) from public, anon;
revoke all on function public.cancel_leave(text) from public, anon;
grant execute on function public.submit_leave(date, date, int, int, text, text) to authenticated;
grant execute on function public.cancel_leave(text) to authenticated;
