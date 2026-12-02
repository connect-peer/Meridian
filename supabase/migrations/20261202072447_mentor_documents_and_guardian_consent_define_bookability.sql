-- A mentor is bookable after the ordinary reviewer has approved the tutor
-- application and guardian consent is verified. Raw document files may be
-- purged after review, so the durable application status is the evidence.
-- There is no second minor-clearance approval step.
begin;

create or replace function public.is_peer_mentor_bookable(p_mentor_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.tutor_verification_requests v
    join public.profiles p on p.id = v.user_id
    join public.tutor_profiles tp on tp.user_id = p.id
    join public.meridian_account_safety safety on safety.user_id = p.id
    where v.user_id = p_mentor_id
      and v.status = 'verified'
      and v.id = (
        select latest.id from public.tutor_verification_requests latest
        where latest.user_id = p_mentor_id
        order by latest.submitted_at desc, latest.id desc
        limit 1
      )
      and p.role in ('mentor', 'both')
      and tp.is_available
      and safety.guardian_consent_verified_at is not null
      and safety.guardian_name is not null
      and safety.guardian_contact is not null
  );
$$;
revoke all on function public.is_peer_mentor_bookable(uuid) from public, anon;
grant execute on function public.is_peer_mentor_bookable(uuid) to authenticated;

do $$
declare
  v text;
  updated_definition text;
  pattern text := $pattern$and exists \([[:space:]]*select 1[[:space:]]+from public\.tutor_verification_requests vr[[:space:]]+where vr\.user_id = tp\.user_id[[:space:]]+and vr\.status = 'verified'[[:space:]]*\)$pattern$;
begin
  v := pg_get_functiondef('public.get_verified_tutor_directory(text,text)'::regprocedure);
  v := replace(v, chr(13) || chr(10), chr(10));
  updated_definition := regexp_replace(v, pattern, 'and public.is_peer_mentor_bookable(tp.user_id)', 'g');
  if updated_definition = v and position('public.is_peer_mentor_bookable(tp.user_id)' in v) = 0 then
    raise exception 'Could not locate verified mentor-directory filter; migration stopped.';
  end if;
  if updated_definition <> v then execute updated_definition; end if;
end;
$$;

do $$
declare
  v text;
  updated_definition text;
  pattern text := $pattern$[[:space:]]*if not exists \([[:space:]]*select 1 from public\.meridian_account_safety where user_id = new\.mentor_id and mentor_cleared_for_minors[[:space:]]*\) then raise exception 'This mentor is not yet cleared by a Meridian safety reviewer\.' using errcode = '42501'; end if;[[:space:]]*$pattern$;
begin
  v := pg_get_functiondef('public.meridian_validate_session_write()'::regprocedure);
  v := replace(v, chr(13) || chr(10), chr(10));
  updated_definition := regexp_replace(v, pattern, '', 'g');
  if updated_definition = v and position('This mentor is not yet cleared by a Meridian safety reviewer.' in v) > 0 then
    raise exception 'Could not locate the separate mentor-clearance booking gate; migration stopped.';
  end if;
  if position('if not public.is_peer_mentor_bookable(new.mentor_id)' in updated_definition) = 0
     or position('Verified guardian consent is required before booking.' in updated_definition) = 0 then
    raise exception 'Verified mentor eligibility or learner consent checks are missing; migration stopped.';
  end if;
  if updated_definition <> v then execute updated_definition; end if;
end;
$$;

do $$
declare
  v text;
  updated_definition text;
  pattern text := $pattern$[[:space:]]*and exists \(select 1 from public\.meridian_account_safety ms[[:space:]]*where ms\.user_id=tp\.user_id and ms\.mentor_cleared_for_minors\)[[:space:]]*$pattern$;
begin
  v := pg_get_functiondef('public.meridian_match_candidates(jsonb)'::regprocedure);
  v := replace(v, chr(13) || chr(10), chr(10));
  updated_definition := regexp_replace(v, pattern, '', 'g');
  if updated_definition = v and position('ms.mentor_cleared_for_minors' in v) > 0 then
    raise exception 'Could not locate the separate mentor-clearance matching gate; migration stopped.';
  end if;
  if position('public.is_peer_mentor_bookable(tp.user_id)' in updated_definition) = 0 then
    raise exception 'Verified mentor eligibility is missing from matching; migration stopped.';
  end if;
  if updated_definition <> v then execute updated_definition; end if;
end;
$$;

drop function if exists public.meridian_minor_mentor_clearance_queue();
drop function if exists public.meridian_review_minor_mentor_clearance(uuid, text, text);

commit;
