-- Require a DOB for new private-profile records and DOB updates.
-- Existing users can provide a DOB through the profile form before their row is updated.
create or replace function public.meridian_require_private_date_of_birth()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.date_of_birth is null then
    raise exception 'Date of birth is required.' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists meridian_require_private_date_of_birth on public.meridian_private_profiles;
create trigger meridian_require_private_date_of_birth
  before insert or update on public.meridian_private_profiles
  for each row execute function public.meridian_require_private_date_of_birth();

comment on column public.meridian_private_profiles.date_of_birth is
  'Required private profile field. Excluded from mentor matching, recommendations, booking decisions, and mentor clearance.';
