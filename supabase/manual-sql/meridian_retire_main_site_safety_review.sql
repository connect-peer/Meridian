-- Retire reviewer authorization from the student-facing Meridian app.
-- The separate Meridian Staff Edge Function checks active staff roles before
-- every safety action and uses service_role for its database work.
-- Run this in Supabase SQL Editor after publishing the main-site code changes.

begin;

create or replace function public.is_peer_connect_verification_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select false;
$$;

revoke all on function public.is_peer_connect_verification_admin() from public, anon;
grant execute on function public.is_peer_connect_verification_admin() to authenticated;

comment on function public.is_peer_connect_verification_admin() is
  'Legacy main-site reviewer access is retired. Safety moderation is authorized through the dedicated Meridian Staff Edge Function.';

commit;
