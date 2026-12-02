-- A reviewer grants mentor clearance only after verifying school documents
-- and guardian consent. Requiring mentor consent again at booking creates a
-- duplicate gate. Keep learner consent and reviewer-approved mentor clearance.
begin;

do $$
declare
  v text;
  updated_definition text;
  pattern text := $pattern$[[:space:]]*if not exists \([[:space:]]*select 1 from public\.meridian_account_safety[[:space:]]*where user_id = new\.mentor_id and guardian_consent_verified_at is not null[[:space:]]*and guardian_name is not null and guardian_contact is not null[[:space:]]*\) then raise exception 'Verified guardian consent is required for the mentor before booking\.' using errcode = '42501'; end if;[[:space:]]*$pattern$;
begin
  v := pg_get_functiondef('public.meridian_validate_session_write()'::regprocedure);
  v := replace(v, chr(13) || chr(10), chr(10));
  updated_definition := regexp_replace(v, pattern, '', 'g');
  if updated_definition = v then
    raise exception 'Could not locate the duplicate mentor guardian-consent booking check; migration stopped.';
  end if;
  if position('Verified guardian consent is required before booking.' in updated_definition) = 0
     or position('This mentor is not yet cleared by a Meridian safety reviewer.' in updated_definition) = 0 then
    raise exception 'The learner consent or mentor clearance booking check is missing; migration stopped.';
  end if;
  execute updated_definition;
end;
$$;

do $$
declare
  v text;
  updated_definition text;
  pattern text := $pattern$and ms\.guardian_consent_verified_at is not null[[:space:]]+and ms\.mentor_cleared_for_minors$pattern$;
begin
  v := pg_get_functiondef('public.meridian_match_candidates(jsonb)'::regprocedure);
  v := replace(v, chr(13) || chr(10), chr(10));
  updated_definition := regexp_replace(v, pattern, 'and ms.mentor_cleared_for_minors', 'g');
  if updated_definition = v then
    raise exception 'Could not locate the duplicate mentor guardian-consent matching check; migration stopped.';
  end if;
  execute updated_definition;
end;
$$;

do $$
declare
  v text;
  updated_definition text;
  pattern text := $pattern$if guardian_details_changed then new\.guardian_consent_verified_at := null; end if;$pattern$;
  replacement text := 'if guardian_details_changed then' || chr(10)
    || '      new.guardian_consent_verified_at := null;' || chr(10)
    || '      new.mentor_cleared_for_minors := false;' || chr(10)
    || '    end if;';
begin
  v := pg_get_functiondef('public.meridian_guard_safety_fields()'::regprocedure);
  v := replace(v, chr(13) || chr(10), chr(10));
  updated_definition := regexp_replace(v, pattern, replacement, 'g');
  if updated_definition = v then
    raise exception 'Could not locate guardian detail reset in safety trigger; migration stopped.';
  end if;
  execute updated_definition;
end;
$$;

comment on table public.meridian_account_safety is
  'Private guardian-consent and reviewer-clearance status. Booking requires learner consent and approved mentor clearance; changing guardian details clears prior consent and mentor clearance.';

commit;
