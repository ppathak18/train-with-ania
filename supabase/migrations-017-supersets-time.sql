-- Train with Ania · supersets, and exercises counted in time or distance. Run after 016, before the new app goes live. Safe to run again.
-- Nothing planned or logged before changes: old exercises stay counted in reps.
begin;

alter table public.workout_items add column if not exists track text not null default 'reps' check (track in ('reps', 'time', 'distance'));
alter table public.workout_items add column if not exists with_next boolean not null default false;
alter table public.set_logs add column if not exists secs int check (secs between 0 and 86400);
alter table public.set_logs add column if not exists metres int check (metres between 0 and 1000000);

-- Programs pass both on to the workouts they make.
create or replace function public.start_program(p_client uuid, p_program uuid, p_start date, p_today date,
  p_days jsonb default '{}', p_replace boolean default false, p_message text default null) returns uuid
language plpgsql set search_path = public as $$
declare p programs; d program_days; cp uuid; w uuid; dt date; last date; n int := 0; old client_programs;
begin
  if not is_coach() then raise exception 'Only the coach can do this'; end if;
  -- One at a time per client, so a double tap can't start it twice.
  perform 1 from profiles where id = p_client and role = 'client' for update;
  if not found then raise exception 'That client was not found'; end if;
  select * into p from programs where id = p_program;
  if not found then raise exception 'That program was not found'; end if;
  if extract(isodow from p_start) <> 1 then raise exception 'A program starts on a Monday'; end if;
  if exists (select 1 from (select distinct coalesce((p_days ->> x.day::text)::int, x.day) m from program_days x where x.program_id = p_program and x.week <= p.weeks) y where m not between 1 and 7)
    or (select count(distinct x.day) <> count(distinct coalesce((p_days ->> x.day::text)::int, x.day)) from program_days x where x.program_id = p_program and x.week <= p.weeks) then
    raise exception 'Choose a different day for each workout';
  end if;
  last := p_start + p.weeks * 7 - 1;
  for old in select * from client_programs where client_id = p_client and starts_on <= last and ends_on >= greatest(p_start, p_today) loop
    if not p_replace then raise exception 'This client already has a program in those weeks'; end if;
    perform stop_program(old.id, greatest(p_start, p_today));
  end loop;
  insert into client_programs (client_id, program_id, name, note, weeks, starts_on, ends_on)
    values (p_client, p_program, p.name, p.note, p.weeks, p_start, last) returning id into cp;
  for d in select * from program_days where program_id = p_program and week <= p.weeks order by week, day loop
    dt := p_start + (d.week - 1) * 7 + coalesce((p_days ->> d.day::text)::int, d.day) - 1;
    continue when dt < p_today;
    insert into workouts (client_id, title, scheduled_on, note, client_program_id) values (p_client, d.title, dt, d.note, cp) returning id into w;
    insert into workout_items (workout_id, position, exercise, sets, reps, load, rest_s, cue, track, with_next)
      select w, i.n - 1, i.v ->> 'exercise', coalesce((i.v ->> 'sets')::int, 3), coalesce(i.v ->> 'reps', '10'), i.v ->> 'load', (i.v ->> 'rest_s')::numeric::int, i.v ->> 'cue',
        coalesce(i.v ->> 'track', 'reps'), coalesce((i.v ->> 'with_next')::boolean, false)
      from jsonb_array_elements(d.items) with ordinality i(v, n);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'This program has no workouts left to plan from that week'; end if;
  if p_message is not null then insert into messages (client_id, sender_id, body) values (p_client, auth.uid(), p_message); end if;
  return cp;
end $$;

-- A timed or distance set is not a lift, so it stays out of strength levels.
create or replace function public.lifts(p_client uuid, p_without uuid default null)
returns table (exercise text, start_e numeric, best_e numeric, best_reps int, top_kg numeric, top_reps int, sessions int)
language sql stable security invoker set search_path = public as $$
  with s as (
    select i.exercise, l.workout_id, l.kg, l.reps, l.done_at, l.kg * (1 + least(coalesce(l.reps, 1), 12) / 30.0) as e
    from set_logs l join workout_items i on i.id = l.item_id
    where l.client_id = p_client and l.kg > 0 and coalesce(l.reps, 1) > 0 and l.secs is null and l.metres is null and l.workout_id is distinct from p_without
  ), f as (select distinct on (s.exercise) s.exercise, s.workout_id from s order by s.exercise, s.done_at)
  select s.exercise, max(s.e) filter (where s.workout_id = f.workout_id), max(s.e),
    (array_agg(s.reps order by s.e desc, s.kg desc))[1], (array_agg(s.kg order by s.kg desc, s.reps desc nulls last))[1],
    (array_agg(s.reps order by s.kg desc, s.reps desc nulls last))[1], count(distinct s.workout_id)::int
  from s join f on f.exercise = s.exercise group by s.exercise order by s.exercise;
$$;

commit;
notify pgrst, 'reload schema';
