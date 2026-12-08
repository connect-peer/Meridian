-- Private, persistent notes owned by one mentor for one learner.
-- A relationship becomes eligible only after a real booked chat has a message.
create table if not exists public.mentor_student_notes (
  mentor_id uuid not null references auth.users(id) on delete cascade,
  learner_id uuid not null references auth.users(id) on delete cascade,
  note text not null default '' check (char_length(note) <= 12000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (mentor_id, learner_id),
  constraint mentor_student_notes_distinct_people check (mentor_id <> learner_id)
);

create or replace function public.meridian_touch_mentor_student_notes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.meridian_touch_mentor_student_notes() from public, anon, authenticated;
drop trigger if exists meridian_touch_mentor_student_notes on public.mentor_student_notes;
create trigger meridian_touch_mentor_student_notes
before update on public.mentor_student_notes
for each row execute function public.meridian_touch_mentor_student_notes();

alter table public.mentor_student_notes enable row level security;
revoke all on table public.mentor_student_notes from public, anon, authenticated;
grant select, insert, update on table public.mentor_student_notes to authenticated;

drop policy if exists "Mentors read their private learner notes" on public.mentor_student_notes;
create policy "Mentors read their private learner notes"
on public.mentor_student_notes for select to authenticated
using (
  mentor_id = (select auth.uid())
  and exists (
    select 1
    from public.peer_sessions s
    where s.mentor_id = mentor_student_notes.mentor_id
      and s.learner_id = mentor_student_notes.learner_id
      and s.starts_at <= now()
      and s.status in ('confirmed', 'completed', 'no_show', 'cancelled')
      and exists (
        select 1 from public.peer_session_messages m where m.session_id = s.id
      )
  )
);

drop policy if exists "Mentors create their private learner notes" on public.mentor_student_notes;
create policy "Mentors create their private learner notes"
on public.mentor_student_notes for insert to authenticated
with check (
  mentor_id = (select auth.uid())
  and exists (
    select 1
    from public.peer_sessions s
    where s.mentor_id = mentor_student_notes.mentor_id
      and s.learner_id = mentor_student_notes.learner_id
      and s.starts_at <= now()
      and s.status in ('confirmed', 'completed', 'no_show', 'cancelled')
      and exists (
        select 1 from public.peer_session_messages m where m.session_id = s.id
      )
  )
);

drop policy if exists "Mentors update their private learner notes" on public.mentor_student_notes;
create policy "Mentors update their private learner notes"
on public.mentor_student_notes for update to authenticated
using (
  mentor_id = (select auth.uid())
  and exists (
    select 1
    from public.peer_sessions s
    where s.mentor_id = mentor_student_notes.mentor_id
      and s.learner_id = mentor_student_notes.learner_id
      and s.starts_at <= now()
      and s.status in ('confirmed', 'completed', 'no_show', 'cancelled')
      and exists (
        select 1 from public.peer_session_messages m where m.session_id = s.id
      )
  )
)
with check (
  mentor_id = (select auth.uid())
  and exists (
    select 1
    from public.peer_sessions s
    where s.mentor_id = mentor_student_notes.mentor_id
      and s.learner_id = mentor_student_notes.learner_id
      and s.starts_at <= now()
      and s.status in ('confirmed', 'completed', 'no_show', 'cancelled')
      and exists (
        select 1 from public.peer_session_messages m where m.session_id = s.id
      )
  )
);
