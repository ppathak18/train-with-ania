-- Train with Ania · migration 010: AI help (consent, daily limits, estimated meals)
-- Run once in Supabase: Dashboard › SQL Editor. Safe to run again. Run it before the new app goes live.
begin;

-- Each client decides whether AI may read their coaching data. Empty means no.
alter table public.profiles add column if not exists consent_ai_at timestamptz;
-- True when the numbers of a meal are an AI estimate, so nobody mistakes them for Ania's.
alter table public.meal_logs add column if not exists estimated boolean not null default false;

-- Consent can only be given by the client, never by the coach, and the database sets the time.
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
    new.consent_ai_at := old.consent_ai_at;
    new.consent_version := old.consent_version;
  else
    if new.consent_health_at is distinct from old.consent_health_at and new.consent_health_at is not null then new.consent_health_at := now(); end if;
    if new.consent_photos_at is distinct from old.consent_photos_at and new.consent_photos_at is not null then new.consent_photos_at := now(); end if;
    if new.consent_ai_at is distinct from old.consent_ai_at and new.consent_ai_at is not null then new.consent_ai_at := now(); end if;
  end if;
  return new;
end $$;

-- One row per AI request, kept for two days, only to count them. Nobody reads or changes it from the app.
create table if not exists public.ai_uses (
  id bigint generated always as identity primary key,
  person_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_uses_person on public.ai_uses (person_id, created_at);
alter table public.ai_uses enable row level security;
revoke all on public.ai_uses from anon, authenticated;

-- Called by the "ai" function before each request: 100 a day for Ania, 15 for a client.
create or replace function public.ai_use(p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); most int := case when is_coach() then 100 else 15 end;
begin
  if me is null then raise exception 'Please sign in first'; end if;
  perform pg_advisory_xact_lock(hashtext('ai:' || me::text)); -- two taps at once are counted one after the other
  delete from ai_uses where person_id = me and created_at < now() - interval '2 days';
  if (select count(*) from ai_uses where person_id = me and created_at > now() - interval '1 day') >= most then
    raise exception 'That’s the limit for AI help today. Try again tomorrow.';
  end if;
  insert into ai_uses (person_id, kind) values (me, left(p_kind, 20));
end $$;
revoke all on function public.ai_use(text) from public, anon;
grant execute on function public.ai_use(text) to authenticated;

commit;
