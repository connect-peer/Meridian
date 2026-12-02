-- Remove DOB storage and age-derived gates while retaining verified guardian
-- consent, active-account controls, and reviewer approval for mentors.
begin;

create or replace function public.meridian_guard_safety_fields()
returns trigger language plpgsql security definer set search_path = '' as $$
declare guardian_details_changed boolean := false;
begin
  if tg_op = 'UPDATE' then
    guardian_details_changed :=
      (new.guardian_name, new.guardian_contact, new.guardian_contact_type)
      is distinct from
      (old.guardian_name, old.guardian_contact, old.guardian_contact_type);
    if auth.uid() = old.user_id then
      if new.mentor_cleared_for_minors is distinct from old.mentor_cleared_for_minors
         or (new.guardian_consent_verified_at is distinct from old.guardian_consent_verified_at
             and not (guardian_details_changed and new.guardian_consent_verified_at is null)) then
        raise exception 'Only Meridian safety reviewers can change consent verification or minor clearance.' using errcode = '42501';
      end if;
    end if;
    if guardian_details_changed then new.guardian_consent_verified_at := null; end if;
  end if;
  if new.guardian_consent_verified_at is not null
     and (new.guardian_name is null or new.guardian_contact is null or new.guardian_contact_type is null) then
    raise exception 'Guardian details are required before consent can be verified.' using errcode = '23514';
  end if;
  if new.guardian_consent_verified_at is not null
     and new.guardian_contact_type = 'email'
     and not public.meridian_guardian_email_allowed(new.guardian_contact) then
    raise exception 'Use a guardian email that is not linked to a regular Meridian account.' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Keep server-ranked matches independent of class distance and DOB. Every
-- candidate mentor must have verified guardian consent and reviewer clearance.
do $$
declare v text; old text; filter_start integer; filter_end integer;
begin
  v := pg_get_functiondef('public.meridian_match_candidates(jsonb)'::regprocedure);
  v := replace(v, chr(13) || chr(10), chr(10));
  old := 'declare actor uuid:=auth.uid(); learner_grade smallint; learner_birth date; learner_city text; learner_state text; learner_tier text;';
  if position(old in v) = 0 then raise exception 'Could not locate mentor matching declaration; migration stopped.'; end if;
  v := replace(v, old, 'declare actor uuid:=auth.uid(); learner_grade smallint; learner_city text; learner_state text; learner_tier text;');
  old := '  select date_of_birth into learner_birth from public.meridian_account_safety where user_id=actor;' || chr(10);
  if position(old in v) = 0 then raise exception 'Could not locate learner DOB matching check; migration stopped.'; end if;
  v := replace(v, old, '');
  old := '      born.mentor_birth as birthday,' || chr(10);
  if position(old in v) = 0 then raise exception 'Could not locate mentor DOB output; migration stopped.'; end if;
  v := replace(v, old, '');
  old := '    left join public.meridian_account_safety sa on sa.user_id=tp.user_id' || chr(10) ||
         '    cross join lateral (select sa.date_of_birth as mentor_birth) born' || chr(10);
  if position(old in v) = 0 then raise exception 'Could not locate mentor DOB join; migration stopped.'; end if;
  v := replace(v, old, '');
  filter_start := position('      and pr.grade between learner_grade+1 and learner_grade+3' in v);
  filter_end := position('      and tp.guidance_languages && goal.preferred_languages' in v);
  if filter_start = 0 or filter_end <= filter_start then
    raise exception 'Could not locate mentor matching filter boundaries; migration stopped.';
  end if;
  v := substring(v from 1 for filter_start - 1)
    || '      and exists (select 1 from public.meridian_account_safety ms' || chr(10)
    || '        where ms.user_id=tp.user_id and ms.guardian_consent_verified_at is not null' || chr(10)
    || '          and ms.mentor_cleared_for_minors)' || chr(10)
    || substring(v from filter_end);
  if position('date_of_birth' in v) > 0 or position('learner_birth' in v) > 0 or position('mentor_birth' in v) > 0 then
    raise exception 'DOB references remain in mentor matching; migration stopped.';
  end if;
  execute v;
end;
$$;

create or replace function public.meridian_check_booking_guardian_account()
returns trigger language plpgsql security definer set search_path = '' as $$
declare guardian_email text;
begin
  select safety.guardian_contact into guardian_email
  from public.meridian_account_safety safety where safety.user_id = new.learner_id;
  if guardian_email is not null and not public.meridian_guardian_email_allowed(guardian_email) then
    raise exception 'Bookings are locked because this guardian email belongs to a regular Meridian account. Ask Meridian staff for help.' using errcode = '42501';
  end if;
  select safety.guardian_contact into guardian_email
  from public.meridian_account_safety safety where safety.user_id = new.mentor_id;
  if guardian_email is not null and not public.meridian_guardian_email_allowed(guardian_email) then
    raise exception 'Bookings are locked because this mentor guardian email belongs to a regular Meridian account. Ask Meridian staff for help.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop function if exists public.meridian_minor_mentor_clearance_queue();
create function public.meridian_minor_mentor_clearance_queue()
returns table(mentor_id uuid, display_name text, grade text, school text, guardian_consent_verified boolean,
              last_decision text, last_note text, last_reviewed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_peer_connect_verification_admin() then
    raise exception 'Only Meridian safety reviewers can view this queue.' using errcode = '42501';
  end if;
  return query
  select p.id, p.display_name::text, p.grade::text, loc.school::text, safety.guardian_consent_verified_at is not null,
         previous.decision, previous.note, previous.reviewed_at
  from public.profiles p
  join public.tutor_profiles tp on tp.user_id = p.id
  join public.profile_locations loc on loc.user_id = p.id
  join public.meridian_account_safety safety on safety.user_id = p.id
  left join lateral (
    select review.decision, review.note, review.reviewed_at
    from public.meridian_minor_mentor_reviews review
    where review.mentor_id = p.id order by review.reviewed_at desc, review.id desc limit 1
  ) previous on true
  where p.role in ('mentor','both','tutor')
    and safety.guardian_consent_verified_at is not null
    and not safety.mentor_cleared_for_minors
    and exists (
      select 1 from public.tutor_verification_requests request
      where request.user_id = p.id and request.status = 'verified'
        and request.id = (select latest.id from public.tutor_verification_requests latest
          where latest.user_id = p.id order by latest.submitted_at desc, latest.id desc limit 1)
        and exists (select 1 from public.tutor_verification_documents doc where doc.request_id = request.id and doc.document_type = 'school_id')
        and exists (select 1 from public.tutor_verification_documents doc where doc.request_id = request.id and doc.document_type = 'fee_receipt')
    )
  order by previous.reviewed_at nulls first, p.id;
end;
$$;
revoke all on function public.meridian_minor_mentor_clearance_queue() from public, anon;
grant execute on function public.meridian_minor_mentor_clearance_queue() to authenticated;

create or replace function public.meridian_review_minor_mentor_clearance(
  p_mentor_id uuid, p_decision text, p_note text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare reviewer uuid := auth.uid();
begin
  if reviewer is null or not public.is_peer_connect_verification_admin() then
    raise exception 'Only Meridian safety reviewers can decide this clearance.' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approved','rejected') then
    raise exception 'Choose approve or reject.' using errcode = '22023';
  end if;
  if p_note is not null and char_length(p_note) > 500 then
    raise exception 'Reviewer notes must be 500 characters or fewer.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.profiles p
    join public.tutor_profiles tp on tp.user_id = p.id
    join public.meridian_account_safety safety on safety.user_id = p.id
    where p.id = p_mentor_id and p.role in ('mentor','both','tutor')
      and safety.guardian_consent_verified_at is not null
      and exists (
        select 1 from public.tutor_verification_requests request
        where request.user_id = p.id and request.status = 'verified'
          and request.id = (select latest.id from public.tutor_verification_requests latest
            where latest.user_id = p.id order by latest.submitted_at desc, latest.id desc limit 1)
          and exists (select 1 from public.tutor_verification_documents doc where doc.request_id = request.id and doc.document_type = 'school_id')
          and exists (select 1 from public.tutor_verification_documents doc where doc.request_id = request.id and doc.document_type = 'fee_receipt')
      )
  ) then
    raise exception 'The mentor needs verified guardian consent and verified school documents before reviewer clearance.' using errcode = '42501';
  end if;
  update public.meridian_account_safety
    set mentor_cleared_for_minors = (p_decision = 'approved'), updated_at = now()
    where user_id = p_mentor_id;
  if not found then raise exception 'The mentor safety record is unavailable.' using errcode = 'P0002'; end if;
  insert into public.meridian_minor_mentor_reviews (mentor_id, reviewer_id, decision, note)
  values (p_mentor_id, reviewer, p_decision, nullif(btrim(p_note), ''));
end;
$$;

create or replace function public.meridian_require_active_account()
returns trigger language plpgsql security definer set search_path = '' as $$
declare actor uuid; account_state text; until_at timestamptz;
begin
  actor := coalesce(nullif(to_jsonb(new)->>'author_id','')::uuid,
                    nullif(to_jsonb(new)->>'sender_id','')::uuid,
                    nullif(to_jsonb(new)->>'learner_id','')::uuid);
  if actor is null then return new; end if;
  select account_status, suspended_until into account_state, until_at
  from public.meridian_user_restrictions where user_id = actor;
  if account_state = 'banned' or (account_state = 'suspended' and (until_at is null or until_at > now())) then
    raise exception 'This Meridian account cannot post or book right now.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.meridian_account_safety safety
    where safety.user_id = actor and safety.guardian_consent_verified_at is not null
      and safety.guardian_name is not null and safety.guardian_contact is not null
  ) then
    raise exception 'Verified parent or guardian consent is required before using Meridian.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Preserve all booking/payment rules while removing only DOB and class-distance gates.
do $$
declare v text; filter_start integer; filter_end integer;
begin
  v := pg_get_functiondef('public.meridian_validate_session_write()'::regprocedure);
  v := replace(v, chr(13) || chr(10), chr(10));
  filter_start := position('    select grade into learner_grade from public.profiles where id = actor;' in v);
  filter_end := position('    if exists (select 1 from public.meridian_user_blocks b where' in v);
  if filter_start = 0 or filter_end <= filter_start then
    raise exception 'Could not locate booking safety-filter boundaries; migration stopped.';
  end if;
  v := substring(v from 1 for filter_start - 1) || $new$    if not exists (
      select 1 from public.meridian_account_safety
      where user_id = actor and guardian_consent_verified_at is not null
        and guardian_name is not null and guardian_contact is not null
    ) then raise exception 'Verified guardian consent is required before booking.' using errcode = '42501'; end if;
    if not public.is_peer_mentor_bookable(new.mentor_id) then
      raise exception 'This Journey map is not currently available for bookings.' using errcode = '42501';
    end if;
    if not exists (
      select 1 from public.meridian_account_safety
      where user_id = new.mentor_id and guardian_consent_verified_at is not null
        and guardian_name is not null and guardian_contact is not null
    ) then raise exception 'Verified guardian consent is required for the mentor before booking.' using errcode = '42501'; end if;
    if not exists (
      select 1 from public.meridian_account_safety where user_id = new.mentor_id and mentor_cleared_for_minors
    ) then raise exception 'This mentor is not yet cleared by a Meridian safety reviewer.' using errcode = '42501'; end if;
    $new$ || substring(v from filter_end);
  if position('date_of_birth' in v) > 0 or position('current_date - interval ''18 years''' in v) > 0 or position('one to three classes ahead' in v) > 0 then
    raise exception 'DOB references remain in the booking validator; migration stopped.';
  end if;
  execute v;
end;
$$;

do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.prosrc ilike '%date_of_birth%') then
    raise exception 'A public function still refers to DOB. Review dependencies before applying this migration.';
  end if;
end;
$$;

alter table public.meridian_account_safety drop column if exists date_of_birth;
comment on table public.meridian_account_safety is 'Private guardian consent and reviewer clearance status. Keep access limited.';
comment on function public.meridian_match_candidates(jsonb) is 'Returns at most three server-ranked mentors without DOB or class-distance filtering.';
commit;

