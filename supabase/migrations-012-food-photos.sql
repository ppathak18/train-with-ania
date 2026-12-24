-- Train with Ania · calories from a food photo. Run after 011. Safe to run again.
alter table public.meal_logs add column if not exists carbs_g int check (carbs_g between 0 and 1000);
alter table public.meal_logs add column if not exists fat_g int check (fat_g between 0 and 500);
-- What was on the plate, for example "Rice (1 cup), grilled chicken (150 g)".
alter table public.meal_logs add column if not exists detail text check (length(detail) <= 1000);
