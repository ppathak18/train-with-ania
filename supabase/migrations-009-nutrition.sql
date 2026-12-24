-- Train with Ania · migration 009: food details, nutrition plans and meal logs
-- Run once in Supabase: Dashboard › SQL Editor. Safe to run again. Run it before the new app goes live.
begin;

-- What Ania must know before she plans anyone's food. Only the client writes it, and sending it is their consent.
create table if not exists public.food_details (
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
create table if not exists public.nutrition_plans (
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
create table if not exists public.meal_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  meal_id text check (length(meal_id) <= 60),
  name text not null check (length(trim(name)) between 1 and 200),
  kcal int check (kcal between 0 and 7000),
  protein_g int check (protein_g between 0 and 500),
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
drop trigger if exists guard_food_details on public.food_details;
create trigger guard_food_details before insert or update on public.food_details
  for each row execute function public.guard_food_details();

create or replace function public.touch_plan() returns trigger
language plpgsql set search_path = public as $$ begin new.updated_at := clock_timestamp(); return new; end $$;
drop trigger if exists touch_plan on public.nutrition_plans;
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
drop trigger if exists guard_meal on public.meal_logs;
create trigger guard_meal before insert or update on public.meal_logs
  for each row execute function public.guard_meal();
revoke all on function public.guard_food_details(), public.touch_plan(), public.guard_meal() from public, anon, authenticated;

grant select, insert, update, delete on public.food_details, public.nutrition_plans, public.meal_logs to authenticated;
revoke all on public.food_details, public.nutrition_plans, public.meal_logs from anon;
alter table public.food_details enable row level security;
alter table public.nutrition_plans enable row level security;
alter table public.meal_logs enable row level security;

drop policy if exists "client and coach see food details" on public.food_details;
create policy "client and coach see food details" on public.food_details for select using (client_id = auth.uid() or is_coach());
drop policy if exists "client gives food details" on public.food_details;
create policy "client gives food details" on public.food_details for insert with check (client_id = auth.uid() and not is_coach());
drop policy if exists "client changes food details" on public.food_details;
create policy "client changes food details" on public.food_details for update using (client_id = auth.uid());

drop policy if exists "client and coach see the plan" on public.nutrition_plans;
create policy "client and coach see the plan" on public.nutrition_plans for select using (client_id = auth.uid() or is_coach());
-- No plan before the client has told us about allergies and conditions.
drop policy if exists "coach writes the plan" on public.nutrition_plans;
create policy "coach writes the plan" on public.nutrition_plans for all using (is_coach())
  with check (is_coach() and exists (select 1 from food_details f where f.client_id = nutrition_plans.client_id));

drop policy if exists "client and coach see meals" on public.meal_logs;
create policy "client and coach see meals" on public.meal_logs for select using (client_id = auth.uid() or is_coach());
drop policy if exists "client logs own meals" on public.meal_logs;
create policy "client logs own meals" on public.meal_logs for insert
  with check (client_id = auth.uid() and exists (select 1 from food_details f where f.client_id = auth.uid()));
drop policy if exists "client changes own meals, coach comments" on public.meal_logs;
create policy "client changes own meals, coach comments" on public.meal_logs for update using (client_id = auth.uid() or is_coach());
drop policy if exists "client removes own meals" on public.meal_logs;
create policy "client removes own meals" on public.meal_logs for delete using (client_id = auth.uid());

-- Meal photos (private bucket).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('meals', 'meals', false, 2097152, array['image/jpeg']) on conflict (id) do nothing;
drop policy if exists "client adds meal photos" on storage.objects;
create policy "client adds meal photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'meals' and (storage.foldername(name))[1] = auth.uid()::text
    and exists (select 1 from public.food_details f where f.client_id = auth.uid()));
drop policy if exists "client deletes meal photos" on storage.objects;
create policy "client deletes meal photos" on storage.objects for delete to authenticated
  using (bucket_id = 'meals' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "client and coach view meal photos" on storage.objects;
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

-- Deleting an account also waits for meal photos to be gone.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Please sign in first'; end if;
  if is_coach() then raise exception 'The coach account can''t be deleted here'; end if;
  if exists (select 1 from storage.objects where bucket_id in ('checkins', 'avatars', 'meals') and (storage.foldername(name))[1] = me::text) then
    raise exception 'Some photos are still there. Please try again.';
  end if;
  delete from auth.users where id = me;
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- A new plan gets its own notification, without any numbers.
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
  elsif new.body like 'Your nutrition plan is %' then t := 'Nutrition plan'; b := who || ' updated your plan'; u := '#/me/food';
  else t := who; b := 'Sent you a message'; u := '#/me/chat';
  end if;
  perform push_to(array[new.client_id], t, b, u, case when u = '#/me/chat' then 'chat' else 'plan' end);
  return null;
exception when others then raise warning 'notification not sent: %', sqlerrm; return null;
end $$;
revoke all on function public.push_message() from public, anon, authenticated;

commit;
