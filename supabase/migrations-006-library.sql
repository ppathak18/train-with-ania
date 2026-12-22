-- Train with Ania · migration 006: exercise library with videos
-- Run once in Supabase: Dashboard › SQL Editor. Safe to run again. Run it before the new app goes live.
begin;

create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = trim(name) and length(name) between 1 and 80),
  area text check (length(area) <= 30),
  how text check (length(how) <= 1000),
  video_url text check (video_url ~ '^https://[^[:space:]]+$' and length(video_url) <= 500),
  created_at timestamptz not null default now()
);
create unique index if not exists exercises_name on public.exercises (lower(name));

alter table public.workout_items add column if not exists exercise_id uuid references public.exercises(id) on delete set null;
create index if not exists workout_items_exercise on public.workout_items (exercise_id);

-- Items are linked to the library by name, so a video reaches every workout that uses the exercise.
create or replace function public.link_item() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.exercise_id := (select e.id from exercises e where lower(e.name) = lower(trim(new.exercise)));
  return new;
end $$;
drop trigger if exists link_item on public.workout_items;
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
drop trigger if exists link_exercise on public.exercises;
create trigger link_exercise after insert or update of name on public.exercises
  for each row execute function public.link_exercise();

-- Ania writes the library; signed-in clients can only read it.
revoke all on public.exercises from anon;
grant select, insert, update, delete on public.exercises to authenticated;
alter table public.exercises enable row level security;
drop policy if exists "members see the library" on public.exercises;
create policy "members see the library" on public.exercises for select
  using (is_coach() or exists (select 1 from profiles p where p.id = auth.uid()));
drop policy if exists "coach writes the library" on public.exercises;
create policy "coach writes the library" on public.exercises for all using (is_coach()) with check (is_coach());

commit;
notify pgrst, 'reload schema';
