-- Keep optional date of birth in a separate, owner-only profile table.
-- Reviewers and matching, booking, age, or mentor-clearance functions cannot access it.
begin;

create table if not exists public.meridian_private_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  date_of_birth date
);

alter table public.meridian_private_profiles enable row level security;
revoke all on public.meridian_private_profiles from anon;
grant select, insert, update on public.meridian_private_profiles to authenticated;
drop policy if exists "Meridian users read own private profile" on public.meridian_private_profiles;
create policy "Meridian users read own private profile" on public.meridian_private_profiles
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Meridian users create own private profile" on public.meridian_private_profiles;
create policy "Meridian users create own private profile" on public.meridian_private_profiles
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Meridian users update own private profile" on public.meridian_private_profiles;
create policy "Meridian users update own private profile" on public.meridian_private_profiles
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'meridian_account_safety' and column_name = 'date_of_birth'
  ) then
    execute 'insert into public.meridian_private_profiles (user_id, date_of_birth) select user_id, date_of_birth from public.meridian_account_safety where date_of_birth is not null on conflict (user_id) do update set date_of_birth = excluded.date_of_birth';
    alter table public.meridian_account_safety drop column date_of_birth;
  end if;
end;
$$;

comment on table public.meridian_private_profiles is
  'Owner-only private profile fields. Not available to safety reviewers or app eligibility checks.';

commit;
