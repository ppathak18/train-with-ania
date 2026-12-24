-- Train with Ania · photos in the chat. Run after 013, before the new app goes live. Safe to run again.
begin;

alter table public.messages add column if not exists photo_path text check (length(photo_path) <= 200);
grant insert (photo_path) on public.messages to authenticated;
-- A photo must be in the folder of the client whose chat it is.
drop policy if exists "send in own thread" on public.messages;
create policy "send in own thread" on public.messages for insert with check (
  sender_id = auth.uid() and (client_id = auth.uid() or is_coach())
  and (photo_path is null or photo_path like client_id::text || '/%'));

-- Photos in the chat (private bucket). Each client has one folder, shared with Ania.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('chat', 'chat', false, 2097152, array['image/jpeg']) on conflict (id) do nothing;
drop policy if exists "add chat photos" on storage.objects;
create policy "add chat photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat' and ((storage.foldername(name))[1] = auth.uid()::text
    or (public.is_coach() and exists (select 1 from public.profiles p where p.role = 'client' and p.id::text = (storage.foldername(name))[1]))));
drop policy if exists "see chat photos" on storage.objects;
create policy "see chat photos" on storage.objects for select to authenticated
  using (bucket_id = 'chat' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_coach()));
-- A client can empty their own folder (deleting an account does). Ania can only delete photos she sent herself.
drop policy if exists "delete chat photos" on storage.objects;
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

-- Deleting an account also waits for chat photos to be gone.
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

-- Notifications for a photo, and for a whole week of workouts at once.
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
revoke all on function public.push_message() from public, anon, authenticated;

commit;
