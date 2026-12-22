-- Train with Ania · database schema (stage 1)
-- Run once in Supabase: Dashboard › SQL Editor › New query › paste › Run.
-- BEFORE running, change the two values in the "settings" insert near the end:
--   coach_email: the email Ania will sign up with (she becomes the coach)
--   join_code:   the code clients type when they sign up (Ania can change it later in the app)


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
  consent_version text,
  avatar_path text,
  created_at timestamptz not null default now()
);

-- Ania's private notes about a client. Only the coach can read this table.
create table public.client_notes (
  client_id uuid primary key references public.profiles(id) on delete cascade,
  notes text not null default '',
  updated_at timestamptz not null default now()
);

create table public.workouts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  scheduled_on date not null default current_date,
  note text,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.workouts (client_id, scheduled_on);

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
  exercise_id uuid references public.exercises(id) on delete set null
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
  end if;
  if auth.uid() <> old.id then
    new.consent_health_at := old.consent_health_at;
    new.consent_photos_at := old.consent_photos_at;
    new.consent_version := old.consent_version;
  else
    if new.consent_health_at is distinct from old.consent_health_at and new.consent_health_at is not null then new.consent_health_at := now(); end if;
    if new.consent_photos_at is distinct from old.consent_photos_at and new.consent_photos_at is not null then new.consent_photos_at := now(); end if;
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

-- Adding an exercise links workouts already made; renaming it renames it there too, so "last time" keeps working.
create or replace function public.link_exercise() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update workout_items set exercise = new.name
    where (exercise_id = new.id and exercise <> new.name) or (exercise_id is null and lower(trim(exercise)) = lower(new.name));
  return null;
end $$;
create trigger link_exercise after insert or update of name on public.exercises
  for each row execute function public.link_exercise();

-- ───────────── API access (row level security below decides which rows) ─────────────

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
-- Messages can't be rewritten or re-attributed: only "read" can change.
revoke insert, update, delete on public.messages from authenticated;
grant insert (client_id, sender_id, body) on public.messages to authenticated;
grant update (read_at) on public.messages to authenticated;
grant execute on function public.is_coach() to authenticated;
revoke all on public.settings from anon;
revoke all on public.client_notes from anon;
revoke all on public.exercises from anon;

-- ───────────── Row level security ─────────────

alter table public.settings enable row level security;
alter table public.profiles enable row level security;
alter table public.client_notes enable row level security;
alter table public.workouts enable row level security;
alter table public.exercises enable row level security;
alter table public.workout_items enable row level security;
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
  sender_id = auth.uid() and (client_id = auth.uid() or is_coach()));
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
  if exists (select 1 from storage.objects where bucket_id in ('checkins', 'avatars') and (storage.foldername(name))[1] = me::text) then
    raise exception 'Some photos are still there. Please try again.';
  end if;
  delete from auth.users where id = me;
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ───────────── Live chat ─────────────

alter publication supabase_realtime add table public.messages;

-- ───────────── Your values ─────────────
-- Change these two before you run this file.
insert into public.settings (id, coach_email, join_code)
values (1, 'ania@example.com', 'ANIA2027');
