-- Extend 30-minute mentor slots through midnight India time (last start 11:30 PM).
-- Keep existing authorization, booking-conflict, blocked-time, and payment checks intact.
do $$
declare
  v_definition text;
  v_updated text;
begin
  select pg_get_functiondef('public.get_peer_session_slots(uuid,uuid,date,integer)'::regprocedure)
    into v_definition;
  if position($old$v_date + time '19:30'$old$ in v_definition) > 0 then
    v_updated := replace(v_definition, $old$v_date + time '19:30'$old$, $new$v_date + time '23:30'$new$);
    if v_updated = v_definition then raise exception 'Could not update the mentor slot generator.'; end if;
    execute v_updated;
  elsif position($new$v_date + time '23:30'$new$ in v_definition) = 0 then
    raise exception 'Expected 7:30 PM slot cutoff was not found in get_peer_session_slots().';
  end if;

  select pg_get_functiondef('public.meridian_validate_session_write()'::regprocedure)
    into v_definition;
  if position($old$extract(hour from new.starts_at at time zone 'Asia/Kolkata') >= 20$old$ in v_definition) > 0 then
    v_updated := replace(v_definition,
      $old$extract(hour from new.starts_at at time zone 'Asia/Kolkata') >= 20$old$,
      $new$(new.starts_at at time zone 'Asia/Kolkata')::time > time '23:30'$new$);
    v_updated := replace(v_updated,
      $old$Choose an open 30-minute time between 8:00 AM and 8:00 PM India time.$old$,
      $new$Choose an open 30-minute time between 8:00 AM and midnight India time (last start 11:30 PM).$new$);
    if v_updated = v_definition then raise exception 'Could not update the booking time limit.'; end if;
    execute v_updated;
  elsif position($new$(new.starts_at at time zone 'Asia/Kolkata')::time > time '23:30'$new$ in v_definition) = 0
     or position($new$Choose an open 30-minute time between 8:00 AM and midnight India time (last start 11:30 PM).$new$ in v_definition) = 0 then
    raise exception 'Expected 8:00 PM booking cutoff was not found in meridian_validate_session_write().';
  end if;
end;
$$;