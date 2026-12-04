-- Fix the active peer_sessions booking trigger identified in Supabase.
-- Keeps its existing checks and changes only the India-time window to 08:00
-- through 23:30 start (the final 30-minute session ends at midnight).
-- Run in Supabase SQL Editor. This file does not modify or delete booking data.

begin;

do $$
declare
  v_definition text;
  v_updated text;
begin
  select pg_get_functiondef('public.enforce_peer_session_rules()'::regprocedure)
    into v_definition;

  if v_definition is null then
    raise exception 'Could not find public.enforce_peer_session_rules().';
  end if;

  v_updated := replace(
    v_definition,
    $old$v_local_start::date <> v_local_end::date$old$,
    $new$(v_local_start::date <> v_local_end::date and not (
        v_local_start::time = time '23:30'
        and v_local_end::date = v_local_start::date + 1
        and v_local_end::time = time '00:00'
       ))$new$
  );
  v_updated := replace(
    v_updated,
    $old$or v_local_end::time > time '20:00'$old$,
    $new$or v_local_start::time > time '23:30'$new$
  );
  v_updated := replace(
    v_updated,
    $old$Choose a company slot between 08:00 and 20:00 India time$old$,
    $new$Choose a company slot between 08:00 and midnight India time (last start 23:30)$new$
  );

  if position($marker$v_local_end::time = time '00:00'$marker$ in v_updated) = 0
     or position($marker$or v_local_start::time > time '23:30'$marker$ in v_updated) = 0
     or position($marker$Choose a company slot between 08:00 and midnight India time (last start 23:30)$marker$ in v_updated) = 0 then
    raise exception 'The active booking trigger did not match the expected 08:00–20:00 rule; no function change was applied.';
  end if;

  if v_updated <> v_definition then
    execute v_updated;
  end if;
end;
$$;

commit;
