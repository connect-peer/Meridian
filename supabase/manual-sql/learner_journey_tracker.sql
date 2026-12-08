-- A student's self-directed, non-academic journey tracker.
-- The learner owns this data; mentors and other learners cannot read it.
create table if not exists public.learner_journey_trackers (
  learner_id uuid primary key references auth.users(id) on delete cascade,
  journey_title text not null check (char_length(trim(journey_title)) between 3 and 140),
  focus_area text not null check (char_length(trim(focus_area)) between 2 and 80),
  starting_point text not null default '' check (char_length(starting_point) <= 600),
  next_step text not null default '' check (char_length(next_step) <= 240),
  initial_clarity smallint not null default 3 check (initial_clarity between 1 and 5),
  action_steps jsonb not null default '[]'::jsonb check (case when jsonb_typeof(action_steps) = 'array' then jsonb_array_length(action_steps) <= 20 else false end),
  checkins jsonb not null default '[]'::jsonb check (case when jsonb_typeof(checkins) = 'array' then jsonb_array_length(checkins) <= 100 else false end),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.meridian_touch_learner_journey_tracker()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.meridian_touch_learner_journey_tracker() from public, anon, authenticated;
drop trigger if exists meridian_touch_learner_journey_tracker on public.learner_journey_trackers;
create trigger meridian_touch_learner_journey_tracker
before update on public.learner_journey_trackers
for each row execute function public.meridian_touch_learner_journey_tracker();

alter table public.learner_journey_trackers enable row level security;
revoke all on table public.learner_journey_trackers from public, anon, authenticated;
grant select, insert, update, delete on table public.learner_journey_trackers to authenticated;

drop policy if exists "Learners manage their own journey tracker" on public.learner_journey_trackers;
create policy "Learners manage their own journey tracker"
on public.learner_journey_trackers for all to authenticated
using (learner_id = (select auth.uid()))
with check (learner_id = (select auth.uid()));
