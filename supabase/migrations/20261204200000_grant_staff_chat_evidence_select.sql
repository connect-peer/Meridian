-- Allow the protected Meridian Staff Edge Function to verify a report/block
-- trigger and read the associated session-chat evidence.
-- End-user grants and RLS policies remain unchanged; service_role is used only
-- by the server-side function, which checks the Safety role, trigger, and audit.
begin;

grant select on table public.meridian_user_blocks, public.peer_session_messages to service_role;

commit;
