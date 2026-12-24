-- Train with Ania · migration 011: daily habits, and swapping an exercise
-- Run once in Supabase: Dashboard › SQL Editor. Safe to run again. Run it before the new app goes live.
begin;

alter table public.workout_items add column if not exists swapped_from text;

-- Up to five small daily goals Ania gives a client. An old one is put away (archived), so its ticks stay.
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  target text check (length(target) <= 60),
  position int not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists habits_client on public.habits (client_id, position);
-- One row for each day a habit was done. day is the date on the client's phone.
create table if not exists public.habit_logs (
  habit_id uuid not null references public.habits(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  done_at timestamptz not null default now(),
  primary key (habit_id, day)
);
create index if not exists habit_logs_client on public.habit_logs (client_id, day);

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
drop trigger if exists guard_habit on public.habits;
create trigger guard_habit before insert or update on public.habits for each row execute function public.guard_habit();
revoke all on function public.guard_habit() from public, anon, authenticated;

revoke all on public.habits, public.habit_logs from anon, authenticated;
grant select, insert, update on public.habits to authenticated;
grant select, insert, delete on public.habit_logs to authenticated;
alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;
drop policy if exists "client and coach see habits" on public.habits;
create policy "client and coach see habits" on public.habits for select using (client_id = auth.uid() or is_coach());
drop policy if exists "coach adds habits" on public.habits;
create policy "coach adds habits" on public.habits for insert with check (is_coach());
drop policy if exists "coach changes habits" on public.habits;
create policy "coach changes habits" on public.habits for update using (is_coach());
drop policy if exists "client and coach see ticks" on public.habit_logs;
create policy "client and coach see ticks" on public.habit_logs for select using (client_id = auth.uid() or is_coach());
-- Ticks can arrive late from a phone without signal, but not for just any date.
drop policy if exists "client ticks own habits" on public.habit_logs;
create policy "client ticks own habits" on public.habit_logs for insert with check (client_id = auth.uid()
  and day between current_date - 14 and current_date + 1
  and exists (select 1 from habits h where h.id = habit_id and h.client_id = auth.uid()));
drop policy if exists "client unticks own habits" on public.habit_logs;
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

-- What the phone shows never includes the message itself, because other people can see a lock screen.
create or replace function public.push_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; t text; b text; u text := '#/me';
begin
  select coalesce(nullif(full_name, ''), 'Someone') into who from profiles where id = new.sender_id;
  if new.sender_id = new.client_id then
    perform push_to(array(select id from profiles where role = 'coach'), who, 'Sent you a message', '#/coach/chat/' || new.client_id, 'chat-' || new.client_id);
    return null;
  end if;
  -- These openings are written by the app itself when Ania plans or reviews something.
  if new.body like 'New workout for %' then t := 'New workout'; b := who || ' planned a workout for you';
  elsif new.body like 'I changed your workout for %' then t := 'Workout changed'; b := who || ' updated your plan';
  elsif new.body like 'Your new program is ready: %' then t := 'New program'; b := who || ' has planned your next weeks';
  elsif new.body like 'I reviewed your check-in: %' then t := 'Check-in reviewed'; b := who || ' has replied';
  elsif new.body like 'Your daily habits are ready: %' or new.body like 'I changed your daily habits: %' then t := 'Daily habits'; b := who || ' updated your habits';
  elsif new.body like 'Your nutrition plan is %' then t := 'Nutrition plan'; b := who || ' updated your plan'; u := '#/me/food';
  else t := who; b := 'Sent you a message'; u := '#/me/chat';
  end if;
  perform push_to(array[new.client_id], t, b, u, case when u = '#/me/chat' then 'chat' else 'plan' end);
  return null;
exception when others then raise warning 'notification not sent: %', sqlerrm; return null;
end $$;
revoke all on function public.push_message() from public, anon, authenticated;

commit;
