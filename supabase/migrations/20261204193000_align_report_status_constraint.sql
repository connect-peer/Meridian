-- Align the report status constraint with the existing member and reviewer flows.
-- New reports are inserted as 'new'; moderation records completed reviews as 'reviewed'.
-- Keep the existing statuses valid for reports already in the database.
begin;

alter table public.reports
  alter column status set default 'new';

alter table public.reports
  drop constraint if exists reports_status_check;

alter table public.reports
  add constraint reports_status_check
  check (status in ('new', 'open', 'reviewing', 'reviewed', 'resolved', 'dismissed'))
  not valid;

alter table public.reports
  validate constraint reports_status_check;

commit;
