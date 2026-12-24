-- Train with Ania · changed injuries, changed check-ins and more messages. Run after 014, before the new app goes live. Safe to run again.
begin;

alter table public.profiles add column if not exists health_changed_at timestamptz;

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

drop trigger if exists push_change on public.profiles;
drop trigger if exists push_change on public.checkins;
create trigger push_change after update on public.profiles for each row
  when (new.health_changed_at is not null and new.health_changed_at is distinct from old.health_changed_at) execute function public.push_change();
create trigger push_change after update on public.checkins for each row
  when (new.reviewed_at is not null and new.edited_at > new.reviewed_at and (old.edited_at is null or old.edited_at <= old.reviewed_at)) execute function public.push_change();
revoke all on function public.push_change() from public, anon, authenticated;

commit;
