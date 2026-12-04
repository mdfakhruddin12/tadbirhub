-- Relief approval, part 2: keep a Pentadbir's approval when a Pengurus Jadual
-- saves from a copy loaded before the approval.
--
-- school_data is saved whole (last write wins). If a Pengurus Jadual's browser
-- still holds a relief record as 'draft' / 'pending' and saves after a
-- Pentadbir approved it, the approval would silently be undone. A non-Pentadbir
-- never turns an approved record back to draft / pending without changing it
-- (the app re-queues a record only when its content changes), so when the
-- incoming record matches the approved one apart from the approval fields,
-- the approved record is kept.

create or replace function public.relief_approval_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  bad int;
  meta constant text[] := array['approval', 'approvedBy', 'approvedAt', 'note'];
begin
  if auth.uid() is null or public.is_pentadbir() then
    return new; -- dashboard / service role, or a Pentadbir
  end if;

  if tg_op = 'UPDATE' and jsonb_typeof(new.data -> 'reliefs') = 'array' then
    new.data := jsonb_set(new.data, '{reliefs}', coalesce((
      select jsonb_agg(coalesce(kept.o, n) order by ord)
      from jsonb_array_elements(new.data -> 'reliefs') with ordinality as x(n, ord)
      left join lateral (
        select o
        from jsonb_array_elements(coalesce(old.data -> 'reliefs', '[]'::jsonb)) o
        where o ->> 'id' = n ->> 'id'
          and coalesce(o ->> 'approval', 'approved') = 'approved'
          and n ->> 'approval' in ('draft', 'pending')
          and (o - meta) = (n - meta)
        limit 1
      ) kept on true
    ), '[]'::jsonb));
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
