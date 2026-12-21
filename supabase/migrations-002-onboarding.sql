-- Run once on a database set up before the new onboarding (Dec 2026).
alter table public.profiles add column if not exists experience text;
alter table public.profiles add column if not exists train_where text;
