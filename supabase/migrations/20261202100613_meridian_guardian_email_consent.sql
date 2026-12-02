-- Guardian email confirmation for Meridian.
-- Confirmation updates only guardian_consent_verified_at. School document review
-- and mentor clearance remain separate, reviewer-controlled decisions.

create table if not exists public.meridian_guardian_consent_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  decision_status text not null default 'pending'
    check (decision_status in ('pending','confirmed','cancelled','expired','superseded')),
  email_status text not null default 'queued'
    check (email_status in ('queued','sent','failed')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  decided_at timestamptz,
  email_sent_at timestamptz
);

create index if not exists meridian_guardian_consent_requests_user_created_idx
  on public.meridian_guardian_consent_requests (user_id, created_at desc);
alter table public.meridian_guardian_consent_requests enable row level security;
revoke all on public.meridian_guardian_consent_requests from public, anon, authenticated;
grant all on public.meridian_guardian_consent_requests to service_role;

-- Only the server-side Edge Function can create a token record. The plaintext
-- token is never stored in PostgreSQL or returned to the browser.
create or replace function public.meridian_create_guardian_consent_request(
  p_user_id uuid,
  p_token_hash text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  safety_row public.meridian_account_safety%rowtype;
  profile_name text;
  request_id uuid;
begin
  if p_user_id is null or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid consent request.' using errcode = '22023';
  end if;

  select * into safety_row
  from public.meridian_account_safety
  where user_id = p_user_id
  for update;
  if not found or safety_row.guardian_contact_type <> 'email'
     or safety_row.guardian_contact is null or safety_row.guardian_name is null then
    raise exception 'Add a parent or guardian email before requesting consent.' using errcode = '23514';
  end if;
  if safety_row.guardian_consent_verified_at is not null then
    return jsonb_build_object('status', 'confirmed');
  end if;
  if not public.meridian_guardian_email_allowed(safety_row.guardian_contact) then
    raise exception 'This guardian email cannot be used for consent. Contact Meridian support.' using errcode = '42501';
  end if;
  if (select count(*) from public.meridian_guardian_consent_requests
      where user_id = p_user_id and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many guardian email requests. Please wait before trying again.' using errcode = '53300';
  end if;

  update public.meridian_guardian_consent_requests
  set decision_status = 'superseded', decided_at = now()
  where user_id = p_user_id and decision_status = 'pending';

  insert into public.meridian_guardian_consent_requests
    (user_id, token_hash, expires_at)
  values
    (p_user_id, p_token_hash, now() + interval '48 hours')
  returning id into request_id;

  select display_name into profile_name from public.profiles where id = p_user_id;
  return jsonb_build_object(
    'status', 'pending', 'request_id', request_id,
    'guardian_email', lower(trim(safety_row.guardian_contact)),
    'guardian_name', safety_row.guardian_name,
    'learner_name', coalesce(nullif(profile_name, ''), 'Your child'),
    'expires_at', now() + interval '48 hours'
  );
end;
$$;

-- The mail result is audit metadata only; it never grants consent.
create or replace function public.meridian_record_guardian_email_result(
  p_request_id uuid,
  p_sent boolean
) returns void
language sql security definer set search_path = '' as $$
  update public.meridian_guardian_consent_requests
  set email_status = case when p_sent then 'sent' else 'failed' end,
      email_sent_at = case when p_sent then now() else email_sent_at end
  where id = p_request_id and decision_status = 'pending';
$$;

-- Confirmation links are bearer tokens. This function accepts only their hash,
-- permits exactly one decision, and verifies guardian details are unchanged.
create or replace function public.meridian_decide_guardian_consent(
  p_token_hash text,
  p_decision text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  request_row public.meridian_guardian_consent_requests%rowtype;
  safety_row public.meridian_account_safety%rowtype;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or p_decision is null or p_decision not in ('confirm','cancel') then
    return jsonb_build_object('status', 'invalid');
  end if;

  select * into request_row
  from public.meridian_guardian_consent_requests
  where token_hash = p_token_hash
  for update;
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  if request_row.decision_status <> 'pending' then
    return jsonb_build_object('status', request_row.decision_status);
  end if;
  if request_row.expires_at <= now() then
    update public.meridian_guardian_consent_requests
      set decision_status = 'expired', decided_at = now() where id = request_row.id;
    return jsonb_build_object('status', 'expired');
  end if;

  select * into safety_row from public.meridian_account_safety
    where user_id = request_row.user_id for update;
  if not found
     or safety_row.guardian_contact_type <> 'email'
     or safety_row.guardian_contact is null
     or safety_row.guardian_name is null
     or not public.meridian_guardian_email_allowed(safety_row.guardian_contact) then
    update public.meridian_guardian_consent_requests
      set decision_status = 'superseded', decided_at = now() where id = request_row.id;
    return jsonb_build_object('status', 'superseded');
  end if;

  if p_decision = 'cancel' then
    update public.meridian_guardian_consent_requests
      set decision_status = 'cancelled', decided_at = now() where id = request_row.id;
    return jsonb_build_object('status', 'cancelled');
  end if;

  update public.meridian_account_safety
    set guardian_consent_verified_at = now(), updated_at = now()
    where user_id = request_row.user_id and guardian_consent_verified_at is null;
  if not found then
    update public.meridian_guardian_consent_requests
      set decision_status = 'superseded', decided_at = now() where id = request_row.id;
    return jsonb_build_object('status', 'superseded');
  end if;
  update public.meridian_guardian_consent_requests
    set decision_status = 'confirmed', decided_at = now() where id = request_row.id;
  return jsonb_build_object('status', 'confirmed');
end;
$$;

-- Non-consuming lookup for email clients/scanners and previously opened links.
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

-- Authenticated users can see only their own high-level email state, never the
-- guardian's email snapshot or token hash.
create or replace function public.meridian_guardian_consent_status()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  consent_at timestamptz;
  request_row public.meridian_guardian_consent_requests%rowtype;
begin
  if actor is null then raise exception 'Sign in to view consent status.' using errcode = '42501'; end if;
  select guardian_consent_verified_at into consent_at
    from public.meridian_account_safety where user_id = actor;
  if consent_at is not null then
    return jsonb_build_object('status', 'confirmed', 'confirmed_at', consent_at);
  end if;
  select * into request_row from public.meridian_guardian_consent_requests
    where user_id = actor order by created_at desc limit 1;
  if not found then return jsonb_build_object('status', 'not_requested'); end if;
  if request_row.decision_status = 'pending' and request_row.expires_at <= now() then
    update public.meridian_guardian_consent_requests
      set decision_status = 'expired', decided_at = now()
      where id = request_row.id;
    return jsonb_build_object('status', 'expired', 'email_status', request_row.email_status,
      'expires_at', request_row.expires_at, 'email_sent_at', request_row.email_sent_at);
  end if;
  return jsonb_build_object('status', request_row.decision_status,
    'email_status', request_row.email_status, 'expires_at', request_row.expires_at,
    'email_sent_at', request_row.email_sent_at);
end;
$$;

-- Changing contact details invalidates outstanding links. Existing base trigger
-- still clears the verified timestamp and mentor clearance.
create or replace function public.meridian_invalidate_guardian_consent_requests()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.guardian_name, new.guardian_contact, new.guardian_contact_type)
      is distinct from (old.guardian_name, old.guardian_contact, old.guardian_contact_type) then
    update public.meridian_guardian_consent_requests
      set decision_status = 'superseded', decided_at = now()
      where user_id = new.user_id and decision_status = 'pending';
  end if;
  return new;
end;
$$;
drop trigger if exists meridian_invalidate_guardian_consent_requests on public.meridian_account_safety;
create trigger meridian_invalidate_guardian_consent_requests
  after update on public.meridian_account_safety
  for each row execute function public.meridian_invalidate_guardian_consent_requests();

-- The browser and reviewer UI cannot set guardian approval directly. The
-- service-role Edge Function is the only app workflow that can do so.
create or replace function public.meridian_require_guardian_email_flow()
returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null
     and new.guardian_consent_verified_at is distinct from old.guardian_consent_verified_at
     and not (
       (new.guardian_name, new.guardian_contact, new.guardian_contact_type)
         is distinct from (old.guardian_name, old.guardian_contact, old.guardian_contact_type)
       and new.guardian_consent_verified_at is null
     ) then
    raise exception 'Guardian approval must be recorded through the parent or guardian email link.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists zz_guardian_consent_email_only on public.meridian_account_safety;
create trigger zz_guardian_consent_email_only
  before update on public.meridian_account_safety
  for each row execute function public.meridian_require_guardian_email_flow();

revoke all on function public.meridian_create_guardian_consent_request(uuid, text) from public, anon, authenticated;
revoke all on function public.meridian_record_guardian_email_result(uuid, boolean) from public, anon, authenticated;
revoke all on function public.meridian_decide_guardian_consent(text, text) from public, anon, authenticated;
revoke all on function public.meridian_guardian_consent_link_status(text) from public, anon, authenticated;
revoke all on function public.meridian_invalidate_guardian_consent_requests() from public, anon, authenticated;
revoke all on function public.meridian_require_guardian_email_flow() from public, anon, authenticated;
revoke all on function public.meridian_guardian_consent_status() from public, anon;
grant execute on function public.meridian_create_guardian_consent_request(uuid, text) to service_role;
grant execute on function public.meridian_record_guardian_email_result(uuid, boolean) to service_role;
grant execute on function public.meridian_decide_guardian_consent(text, text) to service_role;
grant execute on function public.meridian_guardian_consent_link_status(text) to service_role;
grant execute on function public.meridian_guardian_consent_status() to authenticated;

comment on table public.meridian_guardian_consent_requests is
  'Private audit trail for one-time guardian email consent links. Never expose token hashes through the Data API; guardian email/name are not copied into this audit table.';
