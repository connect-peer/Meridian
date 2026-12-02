-- The mentor/learner authorization checks live in meridian-session-action.
-- Its service-role client needs table privileges to read the booking and apply
-- the server-validated status/payment transition. Do not grant these to clients.
begin;

grant select, update on public.peer_sessions to service_role;

commit;
