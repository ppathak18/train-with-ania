-- Train with Ania · strength levels and warmer notifications. Run after 012. Safe to run again.

-- How strong someone is on each exercise, compared only with their own first session.
-- "e" turns a set into one number (weight and reps together), so 40 kg x 10 and 45 kg x 6 can be compared.
-- Runs with the rights of the person asking, so the row rules decide whose sets they see. p_without leaves one workout out.
create or replace function public.lifts(p_client uuid, p_without uuid default null)
returns table (exercise text, start_e numeric, best_e numeric, best_reps int, top_kg numeric, top_reps int, sessions int)
language sql stable security invoker set search_path = public as $$
  with s as (
    select i.exercise, l.workout_id, l.kg, l.reps, l.done_at, l.kg * (1 + least(coalesce(l.reps, 1), 12) / 30.0) as e
    from set_logs l join workout_items i on i.id = l.item_id
    where l.client_id = p_client and l.kg > 0 and coalesce(l.reps, 1) > 0 and l.workout_id is distinct from p_without
  ), f as (select distinct on (s.exercise) s.exercise, s.workout_id from s order by s.exercise, s.done_at)
  select s.exercise, max(s.e) filter (where s.workout_id = f.workout_id), max(s.e),
    (array_agg(s.reps order by s.e desc, s.kg desc))[1], (array_agg(s.kg order by s.kg desc, s.reps desc nulls last))[1],
    (array_agg(s.reps order by s.kg desc, s.reps desc nulls last))[1], count(distinct s.workout_id)::int
  from s join f on f.exercise = s.exercise group by s.exercise order by s.exercise;
$$;
revoke all on function public.lifts(uuid, uuid) from public, anon;
grant execute on function public.lifts(uuid, uuid) to authenticated;

create or replace function public.push_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; t text; b text; u text := '#/me'; x text[];
begin
  select coalesce(nullif(full_name, ''), 'Someone') into who from profiles where id = new.sender_id;
  if new.sender_id = new.client_id then
    perform push_to(array(select id from profiles where role = 'coach'), who, 'Sent you a message', '#/coach/chat/' || new.client_id, 'chat-' || new.client_id);
    return null;
  end if;
  -- These openings are written by the app itself when Ania plans or reviews something.
  -- Phones show these on the lock screen, so they never hold weights, food or health details.
  if new.body like 'New workout for %' then
    x := regexp_match(new.body, '^New workout for ([^:]+): (.+)$');
    t := coalesce(left(x[2], 80) || ' is ready', 'New workout'); b := who || ' planned it for ' || coalesce(x[1], 'you');
  elsif new.body like 'I changed your workout for %' then
    x := regexp_match(new.body, '^I changed your workout for ([^:]+): (.+)$');
    t := coalesce(left(x[2], 80) || ' has changed', 'Workout changed'); b := who || ' updated it. Have a look before you start';
  elsif new.body like 'Your new program is ready: %' then t := 'Your new program is ready'; b := who || ' has planned your next weeks';
  elsif new.body like 'I reviewed your check-in: %' then t := who || ' read your check-in'; b := 'See what ' || who || ' wrote';
  elsif new.body like 'Your daily habits are ready: %' then t := 'Your daily habits are ready'; b := 'See what ' || who || ' picked for you';
  elsif new.body like 'I changed your daily habits: %' then t := 'Your daily habits have changed'; b := 'See what ' || who || ' picked for you';
  elsif new.body like 'Your nutrition plan is %' then t := 'Your nutrition plan is ready'; b := 'See what ' || who || ' planned'; u := '#/me/food';
  else t := who; b := 'Sent you a message'; u := '#/me/chat';
  end if;
  perform push_to(array[new.client_id], t, b, u, case when u = '#/me/chat' then 'chat' else 'plan' end);
  return null;
exception when others then raise warning 'notification not sent: %', sqlerrm; return null;
end $$;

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
