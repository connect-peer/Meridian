-- For existing projects, remove the age floor from database functions.
-- Apply after the Meridian safety, guardian-policy, and reviewer setup SQL.
-- Safe to run after the updated base SQL: already-removed age checks are skipped.
do $$
declare
  v_definition text;
  v_updated text;
begin
  select pg_get_functiondef('public.meridian_require_active_account()'::regprocedure) into v_definition;
  if position('interval ''14 years''' in v_definition) > 0 then
    v_updated := replace(v_definition, $old$
  if birth_date > current_date - interval '14 years' then
    raise exception 'Meridian is currently available to learners aged 14 and older.' using errcode='42501';
  end if;
$old$, '');
    if v_updated = v_definition then raise exception 'Could not safely remove the learner age check.'; end if;
    execute v_updated;
  end if;

  select pg_get_functiondef('public.meridian_validate_session_write()'::regprocedure) into v_definition;
  if position('learner_birth > current_date - interval ''14 years''' in v_definition) > 0 then
    v_updated := replace(v_definition, $old$
    if learner_birth is null or learner_birth > current_date - interval '14 years' then
      raise exception 'Meridian calls are available from age 14.' using errcode = '42501';
    end if;
$old$, $new$
    if learner_birth is null then
      raise exception 'Complete the private date-of-birth check before booking.' using errcode = '42501';
    end if;
$new$);
    if v_updated = v_definition then raise exception 'Could not safely remove the learner booking age check.'; end if;
    v_definition := v_updated;
  end if;
  if position('mentor_birth > current_date - interval ''14 years''' in v_definition) > 0 then
    v_updated := replace(v_definition, $old$
    if mentor_birth is null or mentor_birth > current_date - interval '14 years' then
      raise exception 'This Senior is not cleared for bookings.' using errcode = '42501';
    end if;
$old$, $new$
    if mentor_birth is null then
      raise exception 'A date of birth is required for mentor bookings.' using errcode = '42501';
    end if;
    if mentor_birth > current_date - interval '18 years' and not exists (
      select 1 from public.meridian_account_safety where user_id = new.mentor_id and guardian_consent_verified_at is not null
    ) then raise exception 'Verified guardian consent is required for mentors under 18.' using errcode = '42501'; end if;
$new$);
    if v_updated = v_definition then raise exception 'Could not safely remove the mentor booking age check.'; end if;
    execute v_updated;
  elsif v_definition is distinct from pg_get_functiondef('public.meridian_validate_session_write()'::regprocedure) then
    execute v_definition;
  end if;

  select pg_get_functiondef('public.meridian_match_candidates(jsonb)'::regprocedure) into v_definition;
  if position('learner_birth<=current_date-interval ''14 years''' in v_definition) > 0 then
    v_updated := replace(v_definition,
      $old$      and learner_birth is not null and learner_birth<=current_date-interval '14 years'$old$,
      $new$      and learner_birth is not null$new$);
    if v_updated = v_definition then raise exception 'Could not safely remove the learner matching age check.'; end if;
    v_definition := v_updated;
  end if;
  if position('born.mentor_birth<=current_date-interval ''14 years''' in v_definition) > 0 then
    v_updated := replace(v_definition,
      $old$      and born.mentor_birth is not null and born.mentor_birth<=current_date-interval '14 years'$old$,
      $new$      and born.mentor_birth is not null
      and (born.mentor_birth<=current_date-interval '18 years' or exists(
        select 1 from public.meridian_account_safety ms where ms.user_id=tp.user_id and ms.guardian_consent_verified_at is not null))$new$);
    if v_updated = v_definition then raise exception 'Could not safely remove the mentor matching age check.'; end if;
    v_definition := v_updated;
  end if;
  if v_definition is distinct from pg_get_functiondef('public.meridian_match_candidates(jsonb)'::regprocedure) then
    execute v_definition;
  end if;
end;
$$;