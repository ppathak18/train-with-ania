-- Train with Ania · database schema (stage 1)
-- Run once in Supabase: Dashboard › SQL Editor › New query › paste › Run.
-- BEFORE running, change the values at the very end:
--   coach_email: the email Ania will sign up with (she becomes the coach)
--   join_code:   the code clients type when they sign up (Ania can change it later in the app)
--   YOUR-PROJECT: this project's address, for phone notifications


-- ───────────── Tables ─────────────

create table public.settings (
  id int primary key default 1 check (id = 1),
  coach_email text not null,
  join_code text not null
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'client' check (role in ('coach', 'client')),
  status text not null default 'active' check (status in ('active', 'paused', 'archived')),
  phone text,
  goal text,
  height_cm numeric,
  start_weight_kg numeric,
  diet_pref text,
  injuries text,
  training_days text,
  experience text,
  train_where text,
  onboarded_at timestamptz,
  consent_health_at timestamptz,
  consent_photos_at timestamptz,
  consent_ai_at timestamptz,
  consent_version text,
  avatar_path text,
  health_changed_at timestamptz, -- the client changed their injuries and Ania hasn't confirmed she has seen it
  created_at timestamptz not null default now()
);

-- Ania's private notes about a client. Only the coach can read this table.
create table public.client_notes (
  client_id uuid primary key references public.profiles(id) on delete cascade,
  notes text not null default '',
  updated_at timestamptz not null default now()
);

-- A program is a plan Ania can give to any client. Only she sees these two tables.
create table public.programs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  weeks int not null default 4 check (weeks between 1 and 16),
  note text check (length(note) <= 1000),
  created_at timestamptz not null default now()
);
-- One training day in one week. day: 1 is Monday, 7 is Sunday. items: a list of exercises, in order.
create table public.program_days (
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
create table public.client_programs (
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
create index client_programs_client on public.client_programs (client_id, starts_on);
create index client_programs_program on public.client_programs (program_id);

create table public.workouts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  scheduled_on date not null default current_date,
  note text,
  completed_at timestamptz,
  client_program_id uuid references public.client_programs(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.workouts (client_id, scheduled_on);
create index workouts_client_program on public.workouts (client_program_id);

-- Ania's exercise library: how to do it, and a video link.
create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = trim(name) and length(name) between 1 and 80),
  area text check (length(area) <= 30),
  how text check (length(how) <= 1000),
  video_url text check (video_url ~ '^https://[^[:space:]]+$' and length(video_url) <= 500),
  created_at timestamptz not null default now()
);
create unique index exercises_name on public.exercises (lower(name));

create table public.workout_items (
  id uuid primary key default gen_random_uuid(),
  workout_id uuid not null references public.workouts(id) on delete cascade,
  position int not null default 0,
  exercise text not null,
  sets int not null default 3 check (sets between 1 and 20),
  reps text not null default '10',
  load text,
  rest_s int default 90,
  cue text,
  swapped_from text,
  exercise_id uuid references public.exercises(id) on delete set null,
  track text not null default 'reps' check (track in ('reps', 'time', 'distance')), -- how it is counted; "reps" holds the plan, like "10", "40 s" or "5 km"
  with_next boolean not null default false -- done back to back with the next exercise (superset)
);
create index on public.workout_items (workout_id, position);
create index workout_items_exercise on public.workout_items (exercise_id);

create table public.set_logs (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.workout_items(id) on delete cascade,
  workout_id uuid not null references public.workouts(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  set_no int not null,
  kg numeric,
  reps int,
  secs int check (secs between 0 and 86400),
  metres int check (metres between 0 and 1000000),
  done_at timestamptz not null default now(),
  unique (item_id, set_no)
);
create index on public.set_logs (client_id, done_at);

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  weight_kg numeric,
  waist_cm numeric,
  hips_cm numeric,
  chest_cm numeric,
  energy int check (energy between 1 and 5),
  sleep int check (sleep between 1 and 5),
  hunger int check (hunger between 1 and 5),
  adherence int check (adherence between 1 and 5),
  notes text,
  photo_front text,
  photo_side text,
  photo_back text,
  coach_reply text,
  reviewed_at timestamptz,
  edited_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.checkins (client_id, created_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (length(body) between 1 and 4000),
  photo_path text check (length(photo_path) <= 200),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.messages (client_id, created_at);

-- ───────────── Helpers ─────────────

create or replace function public.is_coach() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'coach');
$$;

-- Anyone may check a join code before signing up (returns true/false only).
create or replace function public.check_join_code(code text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from settings where upper(join_code) = upper(trim(code)));
$$;
grant execute on function public.check_join_code(text) to anon, authenticated;

-- New sign-up: Ania's email becomes the coach; everyone else needs the join code.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare s settings;
begin
  select * into s from settings where id = 1;
  if s is null then raise exception 'App is not set up yet'; end if;
  if lower(new.email) = lower(s.coach_email) then
    insert into profiles (id, email, full_name, role, onboarded_at)
    values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', 'Ania'), 'coach', now());
  else
    if upper(coalesce(trim(new.raw_user_meta_data->>'join_code'), '')) <> upper(s.join_code) then
      raise exception 'Invalid join code';
    end if;
    insert into profiles (id, email, full_name)
    values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''));
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Clients may edit their own profile, but not their role, status or email.
-- Consent can only be given by the client, never by the coach, and the database sets the time.
-- (No signed-in user means the SQL editor, which may change anything.)
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if not is_coach() then
    new.role := old.role;
    new.status := old.status;
    new.email := old.email;
    -- Ania must see a changed injury. Only she can take the mark away.
    new.health_changed_at := case when old.onboarded_at is not null and coalesce(trim(new.injuries), '') <> coalesce(trim(old.injuries), '')
      then now() else old.health_changed_at end;
  end if;
  if auth.uid() <> old.id then
    new.consent_health_at := old.consent_health_at;
    new.consent_photos_at := old.consent_photos_at;
    new.consent_ai_at := old.consent_ai_at;
    new.consent_version := old.consent_version;
  else
    if new.consent_health_at is distinct from old.consent_health_at and new.consent_health_at is not null then new.consent_health_at := now(); end if;
    if new.consent_photos_at is distinct from old.consent_photos_at and new.consent_photos_at is not null then new.consent_photos_at := now(); end if;
    if new.consent_ai_at is distinct from old.consent_ai_at and new.consent_ai_at is not null then new.consent_ai_at := now(); end if;
  end if;
  return new;
end $$;
create trigger guard_profile before update on public.profiles
  for each row execute function public.guard_profile();

-- A profile picture path must be in that person's own folder, and only they can change it.
create or replace function public.guard_avatar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if auth.uid() <> old.id then
    new.avatar_path := old.avatar_path;
  elsif new.avatar_path is not null and split_part(new.avatar_path, '/', 1) <> old.id::text then
    raise exception 'That picture isn''t yours';
  end if;
  return new;
end $$;
create trigger guard_avatar before update on public.profiles
  for each row execute function public.guard_avatar();

-- The reply and "reviewed" on a check-in are Ania's. When a client changes one they sent, the time is noted so Ania can see it.
create or replace function public.guard_checkin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_coach() then
    if tg_op = 'INSERT' then
      new.coach_reply := null;
      new.reviewed_at := null;
      new.created_at := now();
      new.edited_at := null;
    else
      new.id := old.id;
      new.client_id := old.client_id;
      new.coach_reply := old.coach_reply;
      new.reviewed_at := old.reviewed_at;
      new.created_at := old.created_at;
      new.edited_at := case when (new.weight_kg, new.waist_cm, new.hips_cm, new.chest_cm, new.energy, new.sleep, new.hunger, new.adherence, new.notes)
        is distinct from (old.weight_kg, old.waist_cm, old.hips_cm, old.chest_cm, old.energy, old.sleep, old.hunger, old.adherence, old.notes) then now() else old.edited_at end;
    end if;
  elsif auth.uid() is not null and tg_op = 'UPDATE' then
    -- The same clock as edited_at, so a change made after Ania's review always comes back to her.
    if new.reviewed_at is distinct from old.reviewed_at and new.reviewed_at is not null then new.reviewed_at := now(); end if;
  end if;
  return new;
end $$;
create trigger guard_checkin before insert or update on public.checkins
  for each row execute function public.guard_checkin();

-- A client can only mark their own workout as finished.
create or replace function public.guard_workout() returns trigger
language plpgsql security definer set search_path = public as $$
declare finished timestamptz := new.completed_at;
begin
  if auth.uid() is not null and not is_coach() then
    new := old;
    new.completed_at := finished;
  end if;
  return new;
end $$;
create trigger guard_workout before update on public.workouts
  for each row execute function public.guard_workout();

-- Items are linked to the library by name, so a video reaches every workout that uses the exercise.
create or replace function public.link_item() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.exercise_id := (select e.id from exercises e where lower(e.name) = lower(trim(new.exercise)));
  return new;
end $$;
create trigger link_item before insert or update of exercise on public.workout_items
  for each row execute function public.link_item();

-- Adding an exercise links workouts already made; renaming it renames it there and in programs, so "last time" keeps working.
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
create trigger link_exercise after insert or update of name on public.exercises
  for each row execute function public.link_exercise();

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
revoke all on function public.stop_program(uuid, date) from public, anon;
revoke all on function public.start_program(uuid, uuid, date, date, jsonb, boolean, text) from public, anon;
grant execute on function public.stop_program(uuid, date) to authenticated;
grant execute on function public.start_program(uuid, uuid, date, date, jsonb, boolean, text) to authenticated;


-- ───────────── API access (row level security below decides which rows) ─────────────

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
-- Messages can't be rewritten or re-attributed: only "read" can change.
revoke insert, update, delete on public.messages from authenticated;
grant insert (client_id, sender_id, body, photo_path) on public.messages to authenticated;
grant update (read_at) on public.messages to authenticated;
grant execute on function public.is_coach() to authenticated;
revoke all on public.settings from anon;
revoke all on public.client_notes from anon;
revoke all on public.exercises from anon;
revoke all on public.programs, public.program_days, public.client_programs from anon;

-- ───────────── Row level security ─────────────

alter table public.settings enable row level security;
alter table public.profiles enable row level security;
alter table public.client_notes enable row level security;
alter table public.workouts enable row level security;
alter table public.exercises enable row level security;
alter table public.workout_items enable row level security;
alter table public.programs enable row level security;
alter table public.program_days enable row level security;
alter table public.client_programs enable row level security;
alter table public.set_logs enable row level security;
alter table public.checkins enable row level security;
alter table public.messages enable row level security;

create policy "coach reads settings" on public.settings for select using (is_coach());
create policy "coach updates settings" on public.settings for update using (is_coach());

create policy "see own profile or coach sees all" on public.profiles for select
  using (id = auth.uid() or is_coach() or role = 'coach');
create policy "update own profile or coach" on public.profiles for update
  using (id = auth.uid() or is_coach());

create policy "only the coach" on public.client_notes for all using (is_coach()) with check (is_coach());

create policy "client sees own workouts" on public.workouts for select using (client_id = auth.uid() or is_coach());
create policy "coach writes workouts" on public.workouts for insert with check (is_coach());
create policy "client completes, coach edits" on public.workouts for update using (client_id = auth.uid() or is_coach());
create policy "coach deletes workouts" on public.workouts for delete using (is_coach());

create policy "see items of visible workouts" on public.workout_items for select
  using (is_coach() or exists (select 1 from workouts w where w.id = workout_id and w.client_id = auth.uid()));
create policy "coach writes items" on public.workout_items for all using (is_coach()) with check (is_coach());

create policy "members see the library" on public.exercises for select
  using (is_coach() or exists (select 1 from profiles p where p.id = auth.uid()));
create policy "coach writes the library" on public.exercises for all using (is_coach()) with check (is_coach());

create policy "only the coach" on public.programs for all using (is_coach()) with check (is_coach());
create policy "only the coach" on public.program_days for all using (is_coach()) with check (is_coach());
create policy "client sees own programs" on public.client_programs for select using (client_id = auth.uid() or is_coach());
create policy "coach writes client programs" on public.client_programs for all using (is_coach()) with check (is_coach());

create policy "see own logs" on public.set_logs for select using (client_id = auth.uid() or is_coach());
create policy "client logs own sets" on public.set_logs for insert with check (
  client_id = auth.uid() and exists (select 1 from workouts w where w.id = workout_id and w.client_id = auth.uid()));
create policy "client edits own logs" on public.set_logs for update using (client_id = auth.uid());
create policy "client removes own logs" on public.set_logs for delete using (client_id = auth.uid());

create policy "see own checkins" on public.checkins for select using (client_id = auth.uid() or is_coach());
create policy "client sends checkin" on public.checkins for insert with check (client_id = auth.uid());
create policy "client fixes own, coach replies" on public.checkins for update using (client_id = auth.uid() or is_coach());

create policy "see own thread" on public.messages for select using (client_id = auth.uid() or is_coach());
create policy "send in own thread" on public.messages for insert with check (
  sender_id = auth.uid() and (client_id = auth.uid() or is_coach())
  and (photo_path is null or photo_path like client_id::text || '/%'));
create policy "mark read" on public.messages for update
  using (sender_id <> auth.uid() and (client_id = auth.uid() or is_coach()));

-- ───────────── Photos (private bucket) ─────────────

insert into storage.buckets (id, name, public) values ('checkins', 'checkins', false)
  on conflict (id) do nothing;

create policy "client uploads own photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'checkins' and (storage.foldername(name))[1] = auth.uid()::text
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.consent_photos_at is not null));
create policy "client deletes own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'checkins' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "client and coach view photos" on storage.objects for select to authenticated
  using (bucket_id = 'checkins' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_coach()));

-- Profile pictures (private bucket): each person looks after their own.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('avatars', 'avatars', false, 1048576, array['image/jpeg'])
  on conflict (id) do nothing;
create policy "add own picture" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "remove own picture" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "see own, coach sees all, clients see the coach" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_coach()
    or exists (select 1 from public.profiles p where p.role = 'coach' and p.id::text = (storage.foldername(name))[1])));

-- A client deletes their own account and everything linked to it.
-- The app removes the photos first; this refuses to run while any are left.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Please sign in first'; end if;
  if is_coach() then raise exception 'The coach account can''t be deleted here'; end if;
  if exists (select 1 from storage.objects where bucket_id in ('checkins', 'avatars', 'meals', 'chat') and (storage.foldername(name))[1] = me::text) then
    raise exception 'Some photos are still there. Please try again.';
  end if;
  delete from auth.users where id = me;
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ───────────── Live chat ─────────────

alter publication supabase_realtime add table public.messages;

-- ───────────── Phone notifications ─────────────
-- These also need the Edge Function in supabase/functions/push (see the top of that file).

create extension if not exists pg_net;
create extension if not exists pg_cron;
-- Where to send, the secret the database signs its calls with, and the keys the function makes. Nobody in the app can read it.
create table public.push_config (
  id int primary key default 1 check (id = 1),
  url text not null,
  secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  public_key text,
  private_key jsonb
);
-- One row per phone or browser with notifications on. Used only through the functions below.
create table public.push_subs (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique check (length(endpoint) <= 1000 and endpoint ~ '^https://([a-z0-9-]+\.)*(googleapis\.com|google\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)/'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  tz text not null default 'UTC',
  created_at timestamptz not null default now()
);
create index push_subs_person on public.push_subs (person_id);
alter table public.push_config enable row level security;
alter table public.push_subs enable row level security;
revoke all on public.push_config, public.push_subs from anon, authenticated;
grant select, update on public.push_config to service_role;
grant select, delete on public.push_subs to service_role;

alter table public.profiles add column if not exists reminders boolean not null default true;
alter table public.profiles add column if not exists reminded_on date;

-- Turn notifications on for this phone. If someone else used it before, it stops getting theirs.
create or replace function public.save_push(p_endpoint text, p_p256dh text, p_auth text, p_tz text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid()) then raise exception 'Please sign in first'; end if;
  delete from push_subs where endpoint = p_endpoint;
  insert into push_subs (person_id, endpoint, p256dh, auth, tz) values (auth.uid(), p_endpoint, p_p256dh, p_auth,
    coalesce((select name from pg_timezone_names where name = p_tz limit 1), 'UTC'));
  delete from push_subs where person_id = auth.uid() and id not in (select id from push_subs where person_id = auth.uid() order by created_at desc, id limit 10);
end $$;
create or replace function public.remove_push(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subs where endpoint = p_endpoint and person_id = auth.uid();
$$;

-- Hands a notification to the Edge Function. It never stops the message or check-in it is about.
create or replace function public.push_to(people uuid[], title text, body text, url text, tag text) returns void
language plpgsql security definer set search_path = public as $$
declare c push_config;
begin
  if not exists (select 1 from push_subs where person_id = any(people)) then return; end if;
  select * into c from push_config where id = 1;
  if not found then return; end if;
  perform net.http_post(url := c.url, body := jsonb_build_object('people', to_jsonb(people), 'title', title, 'body', body, 'url', url, 'tag', tag),
    headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', c.secret), timeout_milliseconds := 15000);
exception when others then raise warning 'notification not sent: %', sqlerrm;
end $$;

create or replace function public.test_push() returns void
language sql security definer set search_path = public as $$
  select push_to(array[auth.uid()], 'Notifications are on', 'This is how they will look.', '#/', 'test');
$$;

-- What the phone shows never includes the message itself, because other people can see a lock screen.
create or replace function public.push_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; t text; b text; u text := '#/me'; x text[];
begin
  select coalesce(nullif(full_name, ''), 'Someone') into who from profiles where id = new.sender_id;
  if new.sender_id = new.client_id then
    perform push_to(array(select id from profiles where role = 'coach'), who, case when new.photo_path is null then 'Sent you a message' else 'Sent you a photo' end, '#/coach/chat/' || new.client_id, 'chat-' || new.client_id);
    return null;
  end if;
  -- These openings are written by the app itself when Ania plans or reviews something.
  -- Phones show these on the lock screen, so they never hold weights, food or health details.
  if new.body like 'New workout for %' then
    x := regexp_match(new.body, '^New workout for ([^:]+): (.+)$');
    t := coalesce(left(x[2], 80) || ' is ready', 'New workout'); b := who || ' planned it for ' || coalesce(x[1], 'you');
  elsif new.body like 'New workouts for %' then t := 'Your new workouts are ready'; b := who || ' has planned them for you';
  elsif new.body like 'I changed your workout for %' then
    x := regexp_match(new.body, '^I changed your workout for ([^:]+): (.+)$');
    t := coalesce(left(x[2], 80) || ' has changed', 'Workout changed'); b := who || ' updated it. Have a look before you start';
  elsif new.body like 'I removed your workout for %' then t := 'A workout was removed'; b := who || ' changed your plan'; u := '#/me/chat';
  elsif new.body like 'I stopped your program: %' then t := 'Your program was stopped'; b := who || ' changed your plan'; u := '#/me/chat';
  elsif new.body like 'I updated my feedback on your check-in: %' then t := who || ' updated the feedback on your check-in'; b := 'See what ' || who || ' wrote'; u := '#/me/progress';
  elsif new.body like 'Your new program is ready: %' then t := 'Your new program is ready'; b := who || ' has planned your next weeks';
  elsif new.body like 'I reviewed your check-in: %' then t := who || ' read your check-in'; b := 'See what ' || who || ' wrote';
  elsif new.body like 'Your daily habits are ready: %' then t := 'Your daily habits are ready'; b := 'See what ' || who || ' picked for you';
  elsif new.body like 'I changed your daily habits: %' then t := 'Your daily habits have changed'; b := 'See what ' || who || ' picked for you';
  elsif new.body like 'Your nutrition plan is %' then t := 'Your nutrition plan is ready'; b := 'See what ' || who || ' planned'; u := '#/me/food';
  else t := who; b := case when new.photo_path is null then 'Sent you a message' else 'Sent you a photo' end; u := '#/me/chat';
  end if;
  perform push_to(array[new.client_id], t, b, u, case when u = '#/me/chat' then 'chat' else 'plan' end);
  return null;
exception when others then raise warning 'notification not sent: %', sqlerrm; return null;
end $$;
create trigger push_message after insert on public.messages for each row execute function public.push_message();

create or replace function public.push_checkin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform push_to(array(select id from profiles where role = 'coach'), (select coalesce(nullif(full_name, ''), 'A client') from profiles where id = new.client_id),
    'Sent a check-in', '#/coach/checkin/' || new.id, 'checkin-' || new.client_id);
  return null;
exception when others then raise warning 'notification not sent: %', sqlerrm; return null;
end $$;
create trigger push_checkin after insert on public.checkins for each row execute function public.push_checkin();

-- A client changed their injuries, or a check-in Ania had already reviewed. The words stay in the app, not on the lock screen.
create or replace function public.push_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; c uuid;
begin
  c := case when tg_table_name = 'profiles' then new.id else (to_jsonb(new) ->> 'client_id')::uuid end;
  select coalesce(nullif(full_name, ''), 'A client') into who from profiles where id = c;
  if tg_table_name = 'profiles' then
    perform push_to(array(select id from profiles where role = 'coach'), who, 'Changed their details. Please have a look', '#/coach/client/' || c, 'details-' || c);
  else
    perform push_to(array(select id from profiles where role = 'coach'), who, 'Changed a check-in you reviewed', '#/coach/checkin/' || new.id, 'checkin-' || c);
  end if;
  return null;
exception when others then raise warning 'notification not sent: %', sqlerrm; return null;
end $$;
create trigger push_change after update on public.profiles for each row
  when (new.health_changed_at is not null and new.health_changed_at is distinct from old.health_changed_at) execute function public.push_change();
create trigger push_change after update on public.checkins for each row
  when (new.reviewed_at is not null and new.edited_at > new.reviewed_at and (old.edited_at is null or old.edited_at <= old.reviewed_at)) execute function public.push_change();

-- Runs every hour. At 8 in the morning where the client is: today's workout, and a check-in that is 7, 10 or 14 days old.
create or replace function public.send_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare r record; w text; wid uuid; due boolean; n int := 0; coach text; before int; after int;
begin
  select coalesce(nullif(full_name, ''), 'Ania') into coach from profiles where role = 'coach' order by created_at limit 1;
  coach := coalesce(coach, 'Ania');
  for r in
    select p.id, p.onboarded_at, s.tz, (now() at time zone s.tz)::date as today
    from profiles p join lateral (select tz from push_subs where person_id = p.id order by created_at desc limit 1) s on true
    where p.role = 'client' and p.status = 'active' and p.reminders and p.onboarded_at is not null
      and extract(hour from now() at time zone s.tz) = 8 and p.reminded_on is distinct from (now() at time zone s.tz)::date
  loop
    w := null; wid := null;
    select title, id into w, wid from workouts where client_id = r.id and scheduled_on = r.today and completed_at is null order by created_at limit 1;
    due := r.today - (coalesce((select max(created_at) from checkins where client_id = r.id), r.onboarded_at) at time zone r.tz)::date in (7, 10, 14);
    continue when w is null and not due;
    update profiles set reminded_on = r.today where id = r.id;
    if w is not null then
      -- The rest of this week, Monday to Sunday: finished already, and still to do besides this one.
      select count(*) filter (where completed_at is not null), count(*) filter (where completed_at is null and id <> wid) into before, after
        from workouts where client_id = r.id and scheduled_on between date_trunc('week', r.today)::date and date_trunc('week', r.today)::date + 6;
      perform push_to(array[r.id], 'Today: ' || w, case when due then 'Your check-in is due too' when before > 0 and after = 0 then 'This one completes your week'
        when before > 0 then before || ' done this week. Ready for the next?' else coach || ' has it ready for you' end, '#/me/workout/' || wid, 'reminder');
    else perform push_to(array[r.id], 'How was your week?', 'Tell ' || coach || ' in your check-in. It takes about 3 minutes', '#/me/checkin', 'reminder'); end if;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function public.push_to(uuid[], text, text, text, text), public.send_reminders(), public.push_message(), public.push_checkin(), public.push_change() from public, anon, authenticated;
revoke all on function public.save_push(text, text, text, text), public.remove_push(text), public.test_push() from public, anon;
grant execute on function public.save_push(text, text, text, text), public.remove_push(text), public.test_push() to authenticated;
select cron.schedule('reminders', '5 * * * *', 'select public.send_reminders()');

-- ───────────── Nutrition ─────────────

-- What Ania must know before she plans anyone's food. Only the client writes it, and sending it is their consent.
create table public.food_details (
  client_id uuid primary key references public.profiles(id) on delete cascade,
  allergies text not null check (length(trim(allergies)) between 1 and 1000),
  conditions text not null check (length(trim(conditions)) between 1 and 1000),
  dislikes text check (length(dislikes) <= 1000),
  birth_year int check (birth_year between 1900 and 2100),
  sex text check (sex in ('female', 'male')),
  activity text check (activity in ('low', 'light', 'high', 'very')),
  consent_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One current plan per client. meals: a list of {id, name, food, swap, kcal, protein_g}, in order.
create table public.nutrition_plans (
  client_id uuid primary key references public.profiles(id) on delete cascade,
  kcal int check (kcal between 800 and 7000),
  protein_g int check (protein_g between 0 and 500),
  carbs_g int check (carbs_g between 0 and 1200),
  fat_g int check (fat_g between 0 and 400),
  meals jsonb not null default '[]' check (jsonb_typeof(meals) = 'array' and jsonb_array_length(meals) <= 10),
  note text check (length(note) <= 2000),
  updated_at timestamptz not null default now()
);

-- A meal the client ticked or added. Name and numbers are copied, so changing the plan later doesn't change the past.
create table public.meal_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  meal_id text check (length(meal_id) <= 60),
  name text not null check (length(trim(name)) between 1 and 200),
  kcal int check (kcal between 0 and 7000),
  protein_g int check (protein_g between 0 and 500),
  carbs_g int check (carbs_g between 0 and 1000),
  fat_g int check (fat_g between 0 and 500),
  detail text check (length(detail) <= 1000), -- what was on the plate, from a photo
  estimated boolean not null default false,
  photo_path text,
  coach_comment text check (length(coach_comment) <= 1000),
  created_at timestamptz not null default now(),
  unique (client_id, day, meal_id)
);

-- The database keeps the times. "updated" moves only when an answer changes, so Ania knows when to check the plan again.
create or replace function public.guard_food_details() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.consent_at := now(); new.updated_at := now();
  else
    new.client_id := old.client_id; new.consent_at := old.consent_at;
    new.updated_at := case when (new.allergies, new.conditions, new.dislikes, new.birth_year, new.sex, new.activity)
      is distinct from (old.allergies, old.conditions, old.dislikes, old.birth_year, old.sex, old.activity) then clock_timestamp() else old.updated_at end;
  end if;
  return new;
end $$;
create trigger guard_food_details before insert or update on public.food_details
  for each row execute function public.guard_food_details();

create or replace function public.touch_plan() returns trigger
language plpgsql set search_path = public as $$ begin new.updated_at := clock_timestamp(); return new; end $$;
create trigger touch_plan before insert or update on public.nutrition_plans
  for each row execute function public.touch_plan();

-- The meal is the client's, the comment is Ania's. A photo must be in the client's own folder.
create or replace function public.guard_meal() returns trigger
language plpgsql security definer set search_path = public as $$
declare said text := new.coach_comment;
begin
  if auth.uid() is null then return new; end if;
  if is_coach() then
    if tg_op = 'UPDATE' then new := old; new.coach_comment := said; end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.coach_comment := null; new.created_at := now();
  else
    new.id := old.id; new.client_id := old.client_id; new.day := old.day; new.meal_id := old.meal_id;
    new.coach_comment := old.coach_comment; new.created_at := old.created_at;
  end if;
  if new.photo_path is not null and split_part(new.photo_path, '/', 1) <> new.client_id::text then raise exception 'That photo isn''t yours'; end if;
  return new;
end $$;
create trigger guard_meal before insert or update on public.meal_logs
  for each row execute function public.guard_meal();
revoke all on function public.guard_food_details(), public.touch_plan(), public.guard_meal() from public, anon, authenticated;

grant select, insert, update, delete on public.food_details, public.nutrition_plans, public.meal_logs to authenticated;
revoke all on public.food_details, public.nutrition_plans, public.meal_logs from anon;
alter table public.food_details enable row level security;
alter table public.nutrition_plans enable row level security;
alter table public.meal_logs enable row level security;

create policy "client and coach see food details" on public.food_details for select using (client_id = auth.uid() or is_coach());
create policy "client gives food details" on public.food_details for insert with check (client_id = auth.uid() and not is_coach());
create policy "client changes food details" on public.food_details for update using (client_id = auth.uid());

create policy "client and coach see the plan" on public.nutrition_plans for select using (client_id = auth.uid() or is_coach());
-- No plan before the client has told us about allergies and conditions.
create policy "coach writes the plan" on public.nutrition_plans for all using (is_coach())
  with check (is_coach() and exists (select 1 from food_details f where f.client_id = nutrition_plans.client_id));

create policy "client and coach see meals" on public.meal_logs for select using (client_id = auth.uid() or is_coach());
create policy "client logs own meals" on public.meal_logs for insert
  with check (client_id = auth.uid() and exists (select 1 from food_details f where f.client_id = auth.uid()));
create policy "client changes own meals, coach comments" on public.meal_logs for update using (client_id = auth.uid() or is_coach());
create policy "client removes own meals" on public.meal_logs for delete using (client_id = auth.uid());

-- Meal photos (private bucket).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('meals', 'meals', false, 2097152, array['image/jpeg']) on conflict (id) do nothing;
create policy "client adds meal photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'meals' and (storage.foldername(name))[1] = auth.uid()::text
    and exists (select 1 from public.food_details f where f.client_id = auth.uid()));
create policy "client deletes meal photos" on storage.objects for delete to authenticated
  using (bucket_id = 'meals' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "client and coach view meal photos" on storage.objects for select to authenticated
  using (bucket_id = 'meals' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_coach()));

-- A client takes back their food consent: details, plan and meals all go. The app removes the photos first.
create or replace function public.stop_nutrition() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Please sign in first'; end if;
  if exists (select 1 from storage.objects where bucket_id = 'meals' and (storage.foldername(name))[1] = me::text) then
    raise exception 'Some photos are still there. Please try again.';
  end if;
  delete from meal_logs where client_id = me;
  delete from nutrition_plans where client_id = me;
  delete from food_details where client_id = me;
end $$;
revoke all on function public.stop_nutrition() from public, anon;
grant execute on function public.stop_nutrition() to authenticated;

-- ───────────── AI help ─────────────

-- One row per AI request, kept for two days, only to count them. Nobody reads or changes it from the app.
create table public.ai_uses (
  id bigint generated always as identity primary key,
  person_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now()
);
create index ai_uses_person on public.ai_uses (person_id, created_at);
alter table public.ai_uses enable row level security;
revoke all on public.ai_uses from anon, authenticated;

-- Called by the "ai" function before each request: 100 a day for Ania, 15 for a client.
create or replace function public.ai_use(p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); most int := case when is_coach() then 100 else 15 end;
begin
  if me is null then raise exception 'Please sign in first'; end if;
  perform pg_advisory_xact_lock(hashtext('ai:' || me::text)); -- two taps at once are counted one after the other
  delete from ai_uses where person_id = me and created_at < now() - interval '2 days';
  if (select count(*) from ai_uses where person_id = me and created_at > now() - interval '1 day') >= most then
    raise exception 'That’s the limit for AI help today. Try again tomorrow.';
  end if;
  insert into ai_uses (person_id, kind) values (me, left(p_kind, 20));
end $$;
revoke all on function public.ai_use(text) from public, anon;
grant execute on function public.ai_use(text) to authenticated;

-- ───────────── Daily habits and exercise swaps ─────────────

-- Up to five small daily goals Ania gives a client. An old one is put away (archived), so its ticks stay.
create table public.habits (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  target text check (length(target) <= 60),
  position int not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
create index habits_client on public.habits (client_id, position);
-- One row for each day a habit was done. day is the date on the client's phone.
create table public.habit_logs (
  habit_id uuid not null references public.habits(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  done_at timestamptz not null default now(),
  primary key (habit_id, day)
);
create index habit_logs_client on public.habit_logs (client_id, day);

create or replace function public.guard_habit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then new.client_id := old.client_id; new.created_at := old.created_at; end if;
  if new.archived_at is null then
    perform 1 from profiles where id = new.client_id for update; -- two saves at once are counted one after the other
    if (select count(*) from habits where client_id = new.client_id and archived_at is null and id <> new.id) >= 5 then
      raise exception 'Five habits is the most. Remove one first.';
    end if;
  end if;
  return new;
end $$;
create trigger guard_habit before insert or update on public.habits for each row execute function public.guard_habit();
revoke all on function public.guard_habit() from public, anon, authenticated;

revoke all on public.habits, public.habit_logs from anon, authenticated;
grant select, insert, update on public.habits to authenticated;
grant select, insert, delete on public.habit_logs to authenticated;
alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;
create policy "client and coach see habits" on public.habits for select using (client_id = auth.uid() or is_coach());
create policy "coach adds habits" on public.habits for insert with check (is_coach());
create policy "coach changes habits" on public.habits for update using (is_coach());
create policy "client and coach see ticks" on public.habit_logs for select using (client_id = auth.uid() or is_coach());
-- Ticks can arrive late from a phone without signal, but not for just any date.
create policy "client ticks own habits" on public.habit_logs for insert with check (client_id = auth.uid()
  and day between current_date - 14 and current_date + 1
  and exists (select 1 from habits h where h.id = habit_id and h.client_id = auth.uid()));
create policy "client unticks own habits" on public.habit_logs for delete using (client_id = auth.uid());

-- A client may swap one exercise of their own unfinished workout for another from Ania's library.
-- swapped_from keeps what Ania planned. Without p_exercise the planned one comes back.
create or replace function public.swap_item(p_item uuid, p_exercise uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare it workout_items; n text; planned text;
begin
  select i.* into it from workout_items i join workouts w on w.id = i.workout_id
    where i.id = p_item and w.client_id = auth.uid() and w.completed_at is null for update of i;
  if not found then raise exception 'This exercise can''t be swapped any more'; end if;
  if exists (select 1 from set_logs where item_id = p_item) then raise exception 'Untick its sets first, then swap'; end if;
  planned := coalesce(it.swapped_from, it.exercise);
  n := case when p_exercise is null then planned else (select name from exercises where id = p_exercise) end;
  if n is null then raise exception 'That exercise is no longer in the library'; end if;
  update workout_items set exercise = n, swapped_from = case when lower(n) = lower(planned) then null else planned end where id = p_item;
end $$;
revoke all on function public.swap_item(uuid, uuid) from public, anon;
grant execute on function public.swap_item(uuid, uuid) to authenticated;

-- ───────────── Your values ─────────────
-- Change these two before you run this file, and YOUR-PROJECT below.
insert into public.settings (id, coach_email, join_code)
values (1, 'ania@example.com', 'ANIA2027');
insert into public.push_config (id, url) values (1, 'https://YOUR-PROJECT.supabase.co/functions/v1/push')
  on conflict (id) do nothing;

-- ───────────── Strength levels ─────────────

-- How strong someone is on each exercise, compared only with their own first session.
-- "e" turns a set into one number (weight and reps together), so 40 kg x 10 and 45 kg x 6 can be compared.
-- Runs with the rights of the person asking, so the row rules decide whose sets they see. p_without leaves one workout out.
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
revoke all on function public.lifts(uuid, uuid) from public, anon;
grant execute on function public.lifts(uuid, uuid) to authenticated;

-- ───────────── Photos in the chat ─────────────

-- Photos in the chat (private bucket). Each client has one folder, shared with Ania.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('chat', 'chat', false, 2097152, array['image/jpeg']) on conflict (id) do nothing;
create policy "add chat photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat' and ((storage.foldername(name))[1] = auth.uid()::text
    or (public.is_coach() and exists (select 1 from public.profiles p where p.role = 'client' and p.id::text = (storage.foldername(name))[1]))));
create policy "see chat photos" on storage.objects for select to authenticated
  using (bucket_id = 'chat' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_coach()));
-- A client can empty their own folder (deleting an account does). Ania can only delete photos she sent herself.
create policy "delete chat photos" on storage.objects for delete to authenticated
  using (bucket_id = 'chat' and ((storage.foldername(name))[1] = auth.uid()::text or (public.is_coach() and owner_id = auth.uid()::text)));

-- Takes a photo off a message you sent yourself. The app deletes the file first.
create or replace function public.remove_chat_photo(p_id uuid) returns public.messages
language plpgsql security definer set search_path = public as $$
declare m messages;
begin
  select * into m from messages where id = p_id and sender_id = auth.uid() for update;
  if m.id is null then raise exception 'That photo can''t be found'; end if;
  if exists (select 1 from storage.objects where bucket_id = 'chat' and name = m.photo_path) then
    raise exception 'The photo couldn''t be deleted. Please try again.';
  end if;
  update messages set photo_path = null, body = case when body = 'Sent a photo' then 'Photo deleted' else body end
    where id = p_id returning * into m;
  return m;
end $$;
revoke all on function public.remove_chat_photo(uuid) from public, anon;
grant execute on function public.remove_chat_photo(uuid) to authenticated;

-- Deletes a message you sent yourself, for both people. Its words are erased and "Message deleted" stays in its place.
-- The app deletes a photo's file first.
create or replace function public.delete_message(p_id uuid) returns public.messages
language plpgsql security definer set search_path = public as $$
declare m messages;
begin
  select * into m from messages where id = p_id and sender_id = auth.uid() for update;
  if m.id is null then raise exception 'That message can''t be found'; end if;
  if exists (select 1 from storage.objects where bucket_id = 'chat' and name = m.photo_path) then
    raise exception 'The photo couldn''t be deleted. Please try again.';
  end if;
  update messages set photo_path = null, body = 'Message deleted', read_at = coalesce(read_at, now())
    where id = p_id returning * into m;
  return m;
end $$;
revoke all on function public.delete_message(uuid) from public, anon;
grant execute on function public.delete_message(uuid) to authenticated;
