-- Feedback is shown to the applicant and included in their notification.
alter table public.tutor_verification_requests add column if not exists review_feedback text;

alter table public.meridian_notifications drop constraint if exists meridian_notifications_type_check;
alter table public.meridian_notifications add constraint meridian_notifications_type_check
  check (type in ('request_received','booking_confirmed','booking_declined','booking_cancelled','session_reminder','mentor_verification_rejected'));

create or replace function public.notify_mentor_verification_rejected()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'rejected' and old.status is distinct from new.status then
    insert into public.meridian_notifications(user_id,type,title,message)
    values (new.user_id,'mentor_verification_rejected','Mentor verification not approved',
      coalesce(nullif(btrim(new.review_feedback),''),
        'Your application was not approved. No reason was recorded. Contact connectpeer00@gmail.com for clarification.')
      || ' Open Settings to review your verification status.');
  end if;
  return new;
end;
$$;
drop trigger if exists mentor_verification_rejected_notice on public.tutor_verification_requests;
create trigger mentor_verification_rejected_notice after update of status on public.tutor_verification_requests
  for each row execute function public.notify_mentor_verification_rejected();
