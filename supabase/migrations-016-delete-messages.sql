-- Train with Ania · delete your own chat messages. Run after 015, before the new app goes live. Safe to run again.
begin;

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

commit;
