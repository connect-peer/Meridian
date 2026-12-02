-- Keep the legacy trigger's immutable session details and status checks, while
-- allowing the authenticated Edge Function's service-role update through.
begin;

do $migration$
declare
  definition text := pg_get_functiondef('public.enforce_peer_session_rules()'::regprocedure);
  old_marker text := $old$begin
  if tg_op = 'INSERT' then$old$;
  new_marker text := $new$begin
  -- The Meridian Edge Function authenticates the participant before this trusted update.
  if tg_op = 'UPDATE' and coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
  ) = 'service_role' then
    if (new.id, new.connection_id, new.session_type_id, new.learner_id, new.mentor_id,
        new.starts_at, new.ends_at, new.timezone)
       is distinct from
       (old.id, old.connection_id, old.session_type_id, old.learner_id, old.mentor_id,
        old.starts_at, old.ends_at, old.timezone) then
      raise exception 'Session details cannot be changed after booking';
    end if;
    if not ((old.status = new.status)
      or (old.status = 'pending' and new.status in ('confirmed', 'declined', 'cancelled'))
      or (old.status = 'confirmed' and new.status in ('completed', 'no_show', 'cancelled'))) then
      raise exception 'That session status change is not allowed';
    end if;
    new.updated_at := now();
    return new;
  end if;

  if tg_op = 'INSERT' then$new$;
begin
  definition := replace(definition, chr(13) || chr(10), chr(10));
  old_marker := replace(old_marker, chr(13) || chr(10), chr(10));
  new_marker := replace(new_marker, chr(13) || chr(10), chr(10));

  if position('-- The Meridian Edge Function authenticates the participant before this trusted update.' in definition) > 0 then
    null;
  elsif position(old_marker in definition) = 0 then
    raise exception 'Could not locate the legacy peer-session update guard; migration stopped.';
  else
    execute replace(definition, old_marker, new_marker);
  end if;
end;
$migration$;

-- The newer validation trigger also needs to route verified service-role
-- requests into its constrained system-transition checks, even if auth.uid()
-- is populated by the API gateway.
do $validator_migration$
declare
  definition text := pg_get_functiondef('public.meridian_validate_session_write()'::regprocedure);
  old_guard text := $old_guard$if actor is null and (
       current_user in ('service_role','postgres')
       or coalesce(
         nullif(current_setting('request.jwt.claim.role', true), ''),
         nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
       ) = 'service_role'
     ) then$old_guard$;
  new_guard text := $new_guard$if (actor is null and current_user in ('service_role','postgres'))
     or coalesce(
       nullif(current_setting('request.jwt.claim.role', true), ''),
       nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
     ) = 'service_role' then$new_guard$;
begin
  definition := replace(definition, chr(13) || chr(10), chr(10));
  old_guard := replace(old_guard, chr(13) || chr(10), chr(10));
  new_guard := replace(new_guard, chr(13) || chr(10), chr(10));

  if position(new_guard in definition) > 0 then
    null;
  elsif position(old_guard in definition) = 0 then
    raise exception 'Could not locate the Meridian service-role booking guard; migration stopped.';
  else
    execute replace(definition, old_guard, new_guard);
  end if;
end;
$validator_migration$;

commit;
