-- Claim each provider event and apply its state changes in the same database
-- transaction. If processing fails, the event claim rolls back and Razorpay can
-- retry it; concurrent duplicate deliveries are serialized by the primary key.
create or replace function public.meridian_process_payment_webhook(
  p_event_id text,
  p_event_name text,
  p_order_id text default null,
  p_payment_id text default null,
  p_amount_paise bigint default null,
  p_provider_status text default null,
  p_refund_payment_id text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claimed_event_id text;
  v_session record;
  v_captured boolean;
  v_terminal boolean;
  v_next_payment_status text;
begin
  if p_event_id is null or length(p_event_id) < 1 or length(p_event_id) > 200 then
    raise exception 'Invalid webhook event id.' using errcode = '22023';
  end if;
  if p_event_name is null or length(p_event_name) < 1 or length(p_event_name) > 120 then
    raise exception 'Invalid webhook event name.' using errcode = '22023';
  end if;

  insert into public.meridian_payment_webhook_events(event_id, event_name)
  values (p_event_id, p_event_name)
  on conflict (event_id) do nothing
  returning event_id into v_claimed_event_id;

  if v_claimed_event_id is null then
    return false;
  end if;

  if p_event_name in ('payment.authorized', 'payment.captured') then
    if p_order_id is null or p_payment_id is null or p_amount_paise is null or p_amount_paise < 0 then
      raise exception 'Incomplete payment webhook data.' using errcode = '22023';
    end if;

    select s.id, s.status, s.payment_status, s.price_inr, s.razorpay_payment_id
      into v_session
      from public.peer_sessions s
      where s.razorpay_order_id = p_order_id
      for update;

    if found
       and (v_session.razorpay_payment_id is null or v_session.razorpay_payment_id = p_payment_id)
       and p_amount_paise = round(v_session.price_inr::numeric * 100)::bigint then
      v_captured := p_event_name = 'payment.captured' or p_provider_status = 'captured';
      v_terminal := v_session.status in ('declined', 'cancelled');

      if v_captured and v_terminal then
        v_next_payment_status := case
          when v_session.payment_status in ('refund_pending', 'refunded') then v_session.payment_status
          else 'refund_pending'
        end;
      elsif v_captured then
        v_next_payment_status := 'captured';
      elsif v_terminal then
        v_next_payment_status := v_session.payment_status;
      else
        -- Razorpay may deliver authorized after captured (or retries can race).
        -- Never let the earlier state move a settled payment backwards.
        v_next_payment_status := case
          when v_session.payment_status in ('captured', 'refund_pending', 'refunded') then v_session.payment_status
          else 'held'
        end;
      end if;

      update public.peer_sessions
        set razorpay_payment_id = p_payment_id, payment_status = v_next_payment_status
        where id = v_session.id;

      if v_captured then
        update public.meridian_session_financials
          set payout_status = case
                when v_terminal and v_next_payment_status = 'refunded' then 'refunded'
                when v_terminal then 'refund_pending'
                else 'captured'
              end,
              updated_at = now()
          where session_id = v_session.id;
      end if;
    end if;
  elsif p_event_name = 'refund.processed' and p_refund_payment_id is not null then
    select s.id into v_session
      from public.peer_sessions s
      where s.razorpay_payment_id = p_refund_payment_id
        and s.payment_status = 'refund_pending'
      for update;
    if found then
      update public.peer_sessions
        set payment_status = 'refunded'
        where id = v_session.id and payment_status = 'refund_pending';
      update public.meridian_session_financials
        set payout_status = 'refunded', updated_at = now()
        where session_id = v_session.id;
    end if;
  end if;

  return true;
end;
$$;

revoke all on function public.meridian_process_payment_webhook(text,text,text,text,bigint,text,text)
  from public, anon, authenticated;
grant execute on function public.meridian_process_payment_webhook(text,text,text,text,bigint,text,text)
  to service_role;
