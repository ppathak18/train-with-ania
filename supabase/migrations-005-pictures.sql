-- Train with Ania · migration 005: profile pictures and fixing a check-in
-- Run once in Supabase: Dashboard › SQL Editor. Safe to run again. Run it before the new app goes live.
begin;

alter table public.profiles add column if not exists avatar_path text;
alter table public.checkins add column if not exists edited_at timestamptz;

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
drop trigger if exists guard_avatar on public.profiles;
create trigger guard_avatar before update on public.profiles
  for each row execute function public.guard_avatar();

-- Profile pictures (private bucket): each person looks after their own.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('avatars', 'avatars', false, 1048576, array['image/jpeg'])
  on conflict (id) do nothing;
drop policy if exists "add own picture" on storage.objects;
create policy "add own picture" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "remove own picture" on storage.objects;
create policy "remove own picture" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "see own, coach sees all, clients see the coach" on storage.objects;
create policy "see own, coach sees all, clients see the coach" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_coach()
    or exists (select 1 from public.profiles p where p.role = 'coach' and p.id::text = (storage.foldername(name))[1])));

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

commit;
notify pgrst, 'reload schema';
