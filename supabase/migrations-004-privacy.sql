-- Train with Ania · migration 004: consent and account deletion
-- Run once in Supabase: Dashboard › SQL Editor. Safe to run again.
begin;

-- When each client agreed, and to which version of the notice. Empty means not agreed (or withdrawn).
alter table public.profiles add column if not exists consent_health_at timestamptz;
alter table public.profiles add column if not exists consent_photos_at timestamptz;
alter table public.profiles add column if not exists consent_version text;

-- Clients may edit their own profile, but not their role, status or email.
-- Consent can only be given by the client, never by the coach, and the database sets the time.
-- (No signed-in user means the SQL editor, which may change anything.)
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if not is_coach() then
    new.role := old.role;
    new.status := old.status;
    new.email := old.email;
  end if;
  if auth.uid() <> old.id then
    new.consent_health_at := old.consent_health_at;
    new.consent_photos_at := old.consent_photos_at;
    new.consent_version := old.consent_version;
  else
    if new.consent_health_at is distinct from old.consent_health_at and new.consent_health_at is not null then new.consent_health_at := now(); end if;
    if new.consent_photos_at is distinct from old.consent_photos_at and new.consent_photos_at is not null then new.consent_photos_at := now(); end if;
  end if;
  return new;
end $$;

-- Photos: uploads need photo consent, and clients can delete their own.
drop policy if exists "client uploads own photos" on storage.objects;
create policy "client uploads own photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'checkins' and (storage.foldername(name))[1] = auth.uid()::text
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.consent_photos_at is not null));
drop policy if exists "client deletes own photos" on storage.objects;
create policy "client deletes own photos" on storage.objects for delete to authenticated
  using (bucket_id = 'checkins' and (storage.foldername(name))[1] = auth.uid()::text);

-- A client deletes their own account and everything linked to it.
-- The app removes the photos first; this refuses to run while any are left.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Please sign in first'; end if;
  if is_coach() then raise exception 'The coach account can''t be deleted here'; end if;
  if exists (select 1 from storage.objects where bucket_id = 'checkins' and (storage.foldername(name))[1] = me::text) then
    raise exception 'Some photos are still there. Please try again.';
  end if;
  delete from auth.users where id = me;
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

commit;
notify pgrst, 'reload schema';
