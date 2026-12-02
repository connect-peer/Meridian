-- Allow the guardian page to show the current one-time link state without
-- consuming it. Only the Edge Function's service-role client may call this.
create or replace function public.meridian_guardian_consent_link_status(
  p_token_hash text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  request_row public.meridian_guardian_consent_requests%rowtype;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('status', 'invalid');
  end if;
  select * into request_row from public.meridian_guardian_consent_requests
    where token_hash = p_token_hash for update;
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  if request_row.decision_status = 'pending' and request_row.expires_at <= now() then
    update public.meridian_guardian_consent_requests
      set decision_status = 'expired', decided_at = now() where id = request_row.id;
    return jsonb_build_object('status', 'expired');
  end if;
  return jsonb_build_object('status', request_row.decision_status);
end;
$$;

revoke all on function public.meridian_guardian_consent_link_status(text) from public, anon, authenticated;
grant execute on function public.meridian_guardian_consent_link_status(text) to service_role;
