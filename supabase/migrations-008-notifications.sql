-- Train with Ania · migration 008: phone notifications
-- Run once in Supabase: Dashboard › SQL Editor. Safe to run again. Run it after 007.
-- It also needs the Edge Function in supabase/functions/push (see the top of that file).
create extension if not exists pg_net;
create extension if not exists pg_cron;
begin;

-- Where to send, the secret the database signs its calls with, and the keys the function makes. Nobody in the app can read it.
create table if not exists public.push_config (
  id int primary key default 1 check (id = 1),
  url text not null,
  secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  public_key text,
  private_key jsonb
);
-- One row per phone or browser with notifications on. Used only through the functions below.
create table if not exists public.push_subs (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique check (length(endpoint) <= 1000 and endpoint ~ '^https://([a-z0-9-]+\.)*(googleapis\.com|google\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)/'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  tz text not null default 'UTC',
  created_at timestamptz not null default now()
);
create index if not exists push_subs_person on public.push_subs (person_id);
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
  else t := who; b := 'Sent you a message'; u := '#/me/chat';
  end if;
  perform push_to(array[new.client_id], t, b, u, case when u = '#/me/chat' then 'chat' else 'plan' end);
  return null;
exception when others then raise warning 'notification not sent: %', sqlerrm; return null;
end $$;
drop trigger if exists push_message on public.messages;
create trigger push_message after insert on public.messages for each row execute function public.push_message();

create or replace function public.push_checkin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform push_to(array(select id from profiles where role = 'coach'), (select coalesce(nullif(full_name, ''), 'A client') from profiles where id = new.client_id),
    'Sent a check-in', '#/coach/checkin/' || new.id, 'checkin-' || new.client_id);
  return null;
exception when others then raise warning 'notification not sent: %', sqlerrm; return null;
end $$;
drop trigger if exists push_checkin on public.checkins;
create trigger push_checkin after insert on public.checkins for each row execute function public.push_checkin();

-- Runs every hour. At 8 in the morning where the client is: today's workout, and a check-in that is 7, 10 or 14 days old.
create or replace function public.send_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare r record; w text; wid uuid; due boolean; n int := 0;
begin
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
    if w is not null then perform push_to(array[r.id], 'Today: ' || w, case when due then 'Your check-in is due too' else 'Ready when you are' end, '#/me/workout/' || wid, 'reminder');
    else perform push_to(array[r.id], 'Time for your check-in', 'It takes about 3 minutes', '#/me/checkin', 'reminder'); end if;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function public.push_to(uuid[], text, text, text, text), public.send_reminders(), public.push_message(), public.push_checkin() from public, anon, authenticated;
revoke all on function public.save_push(text, text, text, text), public.remove_push(text), public.test_push() from public, anon;
grant execute on function public.save_push(text, text, text, text), public.remove_push(text), public.test_push() to authenticated;
select cron.schedule('reminders', '5 * * * *', 'select public.send_reminders()');

commit;

-- ───────────── Your value: this project's own address ─────────────
insert into public.push_config (id, url) values (1, 'https://pljtdudatqfdpafjjafj.supabase.co/functions/v1/push')
  on conflict (id) do nothing;
notify pgrst, 'reload schema';
