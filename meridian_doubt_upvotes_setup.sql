-- Private, persistent upvotes for Meridian Doubts.
-- Vote identities are never exposed to the browser; the RPC returns only a
-- total and whether the signed-in learner has voted on each requested doubt.

begin;

create table if not exists public.doubt_votes (
  doubt_id uuid not null references public.doubts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint doubt_votes_pkey primary key (doubt_id, user_id)
);

alter table public.doubt_votes enable row level security;
revoke all on public.doubt_votes from public, anon, authenticated;
grant select, insert, delete on public.doubt_votes to authenticated;

drop policy if exists "Learners see their own doubt upvotes" on public.doubt_votes;
create policy "Learners see their own doubt upvotes"
  on public.doubt_votes for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Learners cast their own doubt upvotes" on public.doubt_votes;
create policy "Learners cast their own doubt upvotes"
  on public.doubt_votes for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Learners remove their own doubt upvotes" on public.doubt_votes;
create policy "Learners remove their own doubt upvotes"
  on public.doubt_votes for delete to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.meridian_doubt_vote_summary(p_doubt_ids uuid[])
returns table(doubt_id uuid, vote_count bigint, has_voted boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null then
    raise exception 'Sign in to view doubt vote totals.' using errcode = '42501';
  end if;

  return query
    select d.id, count(v.user_id)::bigint,
      coalesce(bool_or(v.user_id = v_actor), false)
    from public.doubts as d
    left join public.doubt_votes as v on v.doubt_id = d.id
    where d.id = any(coalesce(p_doubt_ids, array[]::uuid[]))
    group by d.id;
end;
$$;

revoke all on function public.meridian_doubt_vote_summary(uuid[]) from public, anon;
grant execute on function public.meridian_doubt_vote_summary(uuid[]) to authenticated;

comment on table public.doubt_votes is
  'One private upvote per learner and doubt. Use meridian_doubt_vote_summary for public counts.';

commit;
