-- Meridian: make all 30-minute Bearings calls free until the team changes this setting.
-- Existing paid bookings and their financial records are preserved.
begin;

-- Remove the earlier paid price choices and set every mentor to free.
alter table public.tutor_profiles drop constraint if exists tutor_profiles_meridian_price_check;
alter table public.tutor_profiles drop constraint if exists tutor_profiles_session_price_check;
update public.tutor_profiles set session_price_inr = 0 where session_price_inr is distinct from 0;
update public.meridian_platform_config
set minimum_session_price_inr = 0,
    maximum_session_price_inr = 0,
    updated_at = now()
where singleton = true;

-- Enforce zero pricing on future mentor profile inserts or edits.
create or replace function public.meridian_force_free_mentor_price()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.session_price_inr := 0;
  return new;
end;
$$;
drop trigger if exists meridian_force_free_mentor_price on public.tutor_profiles;
create trigger meridian_force_free_mentor_price
before insert or update on public.tutor_profiles
for each row execute function public.meridian_force_free_mentor_price();

-- The existing booking validator performs all normal checks first. This later
-- trigger keeps zero-price calls in the existing unpaid state, without making
-- them look paid. It also prevents payment-state changes on free calls.
create or replace function public.meridian_keep_free_calls_unpaid()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.price_inr = 0 and new.razorpay_payment_id is null then
    new.payment_status := 'unpaid';
  end if;
  return new;
end;
$$;
drop trigger if exists zzz_meridian_keep_free_calls_unpaid on public.peer_sessions;
create trigger zzz_meridian_keep_free_calls_unpaid
before insert or update on public.peer_sessions
for each row execute function public.meridian_keep_free_calls_unpaid();

-- Free calls do not create settlement-ledger rows. Paid legacy rows remain intact.
drop trigger if exists meridian_snapshot_session_financials on public.peer_sessions;
create trigger meridian_snapshot_session_financials after insert on public.peer_sessions
for each row when (new.price_inr > 0)
execute function public.meridian_snapshot_session_financials();

commit;
