-- Separate, auditable safety approval for verified mentors who may guide minors.
-- Run after supabase_meridian_safety_moderation.sql, meridian_guardian_account_policy.sql, and meridian_safety_review_and_pricing.sql.
begin;

create table if not exists public.meridian_minor_mentor_reviews (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.profiles(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete restrict,
  decision text not null check (decision in ('approved','rejected')),
  note text check (note is null or char_length(note) <= 500),
  reviewed_at timestamptz not null default now()
);
create index if not exists meridian_minor_mentor_reviews_latest_idx
  on public.meridian_minor_mentor_reviews (mentor_id, reviewed_at desc, id desc);
alter table public.meridian_minor_mentor_reviews enable row level security;
revoke all on public.meridian_minor_mentor_reviews from public, anon, authenticated;
grant select on public.meridian_minor_mentor_reviews to authenticated;
drop policy if exists "Verification reviewers read minor mentor review audit" on public.meridian_minor_mentor_reviews;
create policy "Verification reviewers read minor mentor review audit"
  on public.meridian_minor_mentor_reviews for select to authenticated
  using (public.is_peer_connect_verification_admin());

create or replace function public.meridian_minor_mentor_clearance_queue()
returns table(
  mentor_id uuid,
  display_name text,
  grade text,
  school text,
  mentor_is_under_18 boolean,
  last_decision text,
  last_note text,
  last_reviewed_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_peer_connect_verification_admin() then
    raise exception 'Only Meridian safety reviewers can view this queue.' using errcode = '42501';
  end if;
  return query
  select p.id, p.display_name::text, p.grade::text, loc.school::text,
         safety.date_of_birth > current_date - interval '18 years',
         previous.decision, previous.note, previous.reviewed_at
  from public.profiles p
  join public.tutor_profiles tp on tp.user_id = p.id
  join public.profile_locations loc on loc.user_id = p.id
  join public.meridian_account_safety safety on safety.user_id = p.id
  left join lateral (
    select review.decision, review.note, review.reviewed_at
    from public.meridian_minor_mentor_reviews review
    where review.mentor_id = p.id
    order by review.reviewed_at desc, review.id desc limit 1
  ) previous on true
  where p.role in ('mentor','both','tutor')
    and safety.date_of_birth <= current_date
    and not safety.mentor_cleared_for_minors
    and (safety.date_of_birth <= current_date - interval '18 years'
         or safety.guardian_consent_verified_at is not null)
    and exists (
      select 1 from public.tutor_verification_requests request
      where request.user_id = p.id and request.status = 'verified'
        and request.id = (
          select latest.id from public.tutor_verification_requests latest where latest.user_id = p.id
          order by latest.submitted_at desc, latest.id desc limit 1
        )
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
    select 1
    from public.profiles p
    join public.tutor_profiles tp on tp.user_id = p.id
    join public.meridian_account_safety safety on safety.user_id = p.id
    where p.id = p_mentor_id and p.role in ('mentor','both','tutor')
      and safety.date_of_birth <= current_date
      and (safety.date_of_birth <= current_date - interval '18 years'
           or safety.guardian_consent_verified_at is not null)
      and exists (
        select 1 from public.tutor_verification_requests request
        where request.user_id = p.id and request.status = 'verified'
          and request.id = (
          select latest.id from public.tutor_verification_requests latest where latest.user_id = p.id
          order by latest.submitted_at desc, latest.id desc limit 1
        )
          and exists (select 1 from public.tutor_verification_documents doc where doc.request_id = request.id and doc.document_type = 'school_id')
          and exists (select 1 from public.tutor_verification_documents doc where doc.request_id = request.id and doc.document_type = 'fee_receipt')
      )
  ) then
    raise exception 'The mentor must have a valid date of birth, verified school documents, and guardian consent if under 18.' using errcode = '42501';
  end if;
  update public.meridian_account_safety
    set mentor_cleared_for_minors = (p_decision = 'approved'), updated_at = now()
    where user_id = p_mentor_id;
  if not found then raise exception 'The mentor safety record is unavailable.' using errcode = 'P0002'; end if;
  insert into public.meridian_minor_mentor_reviews (mentor_id, reviewer_id, decision, note)
  values (p_mentor_id, reviewer, p_decision, nullif(btrim(p_note), ''));
end;
$$;
revoke all on function public.meridian_review_minor_mentor_clearance(uuid,text,text) from public, anon;
grant execute on function public.meridian_review_minor_mentor_clearance(uuid,text,text) to authenticated;

comment on table public.meridian_minor_mentor_reviews is 'Append-only audit of safety-reviewer decisions for mentors approved to guide minors.';
comment on function public.meridian_review_minor_mentor_clearance(uuid,text,text) is 'Only authorized verification reviewers can approve or reject minor-mentor clearance; eligibility is rechecked on every decision.';
commit;