-- Train with Ania · migration 007: weekly programs
-- Run once in Supabase: Dashboard › SQL Editor. Safe to run again. Run it after 006 and before the new app goes live.
begin;

-- A program is a plan Ania can give to any client. Only she sees these two tables.
create table if not exists public.programs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  weeks int not null default 4 check (weeks between 1 and 16),
  note text check (length(note) <= 1000),
  created_at timestamptz not null default now()
);
-- One training day in one week. day: 1 is Monday, 7 is Sunday. items: a list of exercises, in order.
create table if not exists public.program_days (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs(id) on delete cascade,
  week int not null check (week between 1 and 16),
  day int not null check (day between 1 and 7),
  title text not null check (length(trim(title)) between 1 and 120),
  note text check (length(note) <= 2000),
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 40),
  unique (program_id, week, day)
);

-- A program given to a client. Its workouts are copied, so changing the program later doesn't change them.
create table if not exists public.client_programs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  program_id uuid references public.programs(id) on delete set null,
  name text not null,
  note text,
  weeks int not null,
  starts_on date not null check (extract(isodow from starts_on) = 1),
  ends_on date not null,
  created_at timestamptz not null default now()
);
create index if not exists client_programs_client on public.client_programs (client_id, starts_on);
create index if not exists client_programs_program on public.client_programs (program_id);
alter table public.workouts add column if not exists client_program_id uuid references public.client_programs(id) on delete set null;
create index if not exists workouts_client_program on public.workouts (client_program_id);

-- Stop a client's program from a date: planned workouts from then on go, anything with logged sets stays.
create or replace function public.stop_program(p_id uuid, p_from date) returns int
language plpgsql set search_path = public as $$
declare n int;
begin
  if not is_coach() then raise exception 'Only the coach can do this'; end if;
  delete from workouts w where w.client_program_id = p_id and w.completed_at is null and w.scheduled_on >= p_from
    and not exists (select 1 from set_logs l where l.workout_id = w.id);
  get diagnostics n = row_count;
  delete from client_programs where id = p_id and starts_on >= p_from;
  update client_programs set ends_on = least(ends_on, p_from - 1) where id = p_id;
  return n;
end $$;

-- Give a program to a client: all its workouts are made in one go, or none if something is wrong.
-- p_days moves training days, for example {"1": 2} puts Monday's workout on Tuesday.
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
    insert into workout_items (workout_id, position, exercise, sets, reps, load, rest_s, cue)
      select w, i.n - 1, i.v ->> 'exercise', coalesce((i.v ->> 'sets')::int, 3), coalesce(i.v ->> 'reps', '10'), i.v ->> 'load', (i.v ->> 'rest_s')::numeric::int, i.v ->> 'cue'
      from jsonb_array_elements(d.items) with ordinality i(v, n);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'This program has no workouts left to plan from that week'; end if;
  if p_message is not null then insert into messages (client_id, sender_id, body) values (p_client, auth.uid(), p_message); end if;
  return cp;
end $$;
revoke all on function public.stop_program(uuid, date) from public, anon;
revoke all on function public.start_program(uuid, uuid, date, date, jsonb, boolean, text) from public, anon;
grant execute on function public.stop_program(uuid, date) to authenticated;
grant execute on function public.start_program(uuid, uuid, date, date, jsonb, boolean, text) to authenticated;

-- Renaming an exercise in the library now renames it in programs too.
create or replace function public.link_exercise() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update workout_items set exercise = new.name
    where (exercise_id = new.id and exercise <> new.name) or (exercise_id is null and lower(trim(exercise)) = lower(new.name));
  if tg_op = 'UPDATE' then
    if old.name <> new.name then
      update program_days d set items = (
        select jsonb_agg(case when lower(trim(i.v ->> 'exercise')) = lower(old.name) then jsonb_set(i.v, '{exercise}', to_jsonb(new.name)) else i.v end order by i.n)
        from jsonb_array_elements(d.items) with ordinality i(v, n))
      where exists (select 1 from jsonb_array_elements(d.items) i(v) where lower(trim(i.v ->> 'exercise')) = lower(old.name));
    end if;
  end if;
  return null;
end $$;

revoke all on public.programs, public.program_days, public.client_programs from anon;
grant select, insert, update, delete on public.programs, public.program_days, public.client_programs to authenticated;
alter table public.programs enable row level security;
alter table public.program_days enable row level security;
alter table public.client_programs enable row level security;
drop policy if exists "only the coach" on public.programs;
create policy "only the coach" on public.programs for all using (is_coach()) with check (is_coach());
drop policy if exists "only the coach" on public.program_days;
create policy "only the coach" on public.program_days for all using (is_coach()) with check (is_coach());
drop policy if exists "client sees own programs" on public.client_programs;
create policy "client sees own programs" on public.client_programs for select using (client_id = auth.uid() or is_coach());
drop policy if exists "coach writes client programs" on public.client_programs;
create policy "coach writes client programs" on public.client_programs for all using (is_coach()) with check (is_coach());

commit;
notify pgrst, 'reload schema';
