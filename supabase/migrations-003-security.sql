-- Train with Ania · migration 003: private notes and tamper protection
-- Run once in Supabase: Dashboard › SQL Editor. Safe to run again.
begin;

-- 1. Ania's notes move to their own table that only the coach can read.
create table if not exists public.client_notes (
  client_id uuid primary key references public.profiles(id) on delete cascade,
  notes text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.client_notes enable row level security;
revoke all on public.client_notes from anon;
grant select, insert, update, delete on public.client_notes to authenticated;
drop policy if exists "only the coach" on public.client_notes;
create policy "only the coach" on public.client_notes for all using (is_coach()) with check (is_coach());

-- Clients may edit their own profile, but not their role, status or email.
-- (No signed-in user means the SQL editor, which may change anything.)
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_coach() then
    new.role := old.role;
    new.status := old.status;
    new.email := old.email;
  end if;
  return new;
end $$;

-- Copy any existing notes across, then remove the old column.
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'coach_notes') then
    execute $q$insert into public.client_notes (client_id, notes)
      select id, coach_notes from public.profiles where coalesce(coach_notes, '') <> '' on conflict (client_id) do nothing$q$;
    execute 'alter table public.profiles drop column coach_notes';
  end if;
end $$;

-- 2. Messages: nobody can rewrite one or change who sent it. Only "read" can be set, by the receiver.
revoke insert, update, delete on public.messages from authenticated;
grant insert (client_id, sender_id, body) on public.messages to authenticated;
grant update (read_at) on public.messages to authenticated;
drop policy if exists "mark read" on public.messages;
create policy "mark read" on public.messages for update
  using (sender_id <> auth.uid() and (client_id = auth.uid() or is_coach()));

-- 3. Workouts: a client can only mark their own as finished.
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
drop trigger if exists guard_workout on public.workouts;
create trigger guard_workout before update on public.workouts
  for each row execute function public.guard_workout();

-- 4. Check-ins: the reply and "reviewed" are Ania's, when sending as well as when editing.
create or replace function public.guard_checkin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_coach() then
    if tg_op = 'INSERT' then
      new.coach_reply := null;
      new.reviewed_at := null;
      new.created_at := now();
    else
      new.coach_reply := old.coach_reply;
      new.reviewed_at := old.reviewed_at;
      new.created_at := old.created_at;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_checkin on public.checkins;
create trigger guard_checkin before insert or update on public.checkins
  for each row execute function public.guard_checkin();

commit;
notify pgrst, 'reload schema';
