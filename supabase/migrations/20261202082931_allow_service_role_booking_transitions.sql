-- Supabase's server-side secret key can be mapped to the service_role JWT claim
-- while PostgREST's current_user is not literally named service_role. Preserve
-- the trigger's strict transition checks while recognizing that signed role.
begin;

do $migration$
declare
  definition text := pg_get_functiondef('public.meridian_validate_session_write()'::regprocedure);
  old_condition text := $old$if actor is null and current_user in ('service_role','postgres') then$old$;
  new_condition text := $new$if actor is null and (
       current_user in ('service_role','postgres')
       or coalesce(
         nullif(current_setting('request.jwt.claim.role', true), ''),
         nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
       ) = 'service_role'
     ) then$new$;
begin
  if position(old_condition in definition) > 0 then
    execute replace(definition, old_condition, new_condition);
  elsif position(new_condition in definition) = 0 then
    raise exception 'Could not locate the service-role branch in meridian_validate_session_write; migration stopped.';
  end if;
end;
$migration$;

commit;
