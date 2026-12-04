-- Add connectpeer00@gmail.com to Meridian's safety reviewer allowlist.
-- Run in Supabase SQL Editor while signed into the Meridian project.
begin;

do $$
declare
  reviewer_id uuid;
begin
  if to_regclass('public.verification_admins') is null then
    raise exception 'The verification_admins table is missing. Run the Meridian safety reviewer setup migration first.';
  end if;

  select id
    into reviewer_id
    from auth.users
   where lower(email) = lower('connectpeer00@gmail.com')
   limit 1;

  if reviewer_id is null then
    raise exception 'No Supabase Auth account exists for connectpeer00@gmail.com. Create/sign in to that account first, then run this SQL again.';
  end if;

  insert into public.verification_admins (user_id)
  values (reviewer_id)
  on conflict (user_id) do nothing;
end;
$$;

commit;

select reviewer.user_id, auth_user.email
  from public.verification_admins as reviewer
  join auth.users as auth_user on auth_user.id = reviewer.user_id
 where lower(auth_user.email) = lower('connectpeer00@gmail.com');
