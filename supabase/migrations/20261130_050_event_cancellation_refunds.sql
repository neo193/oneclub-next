begin;

-- Club-side event cancellation (design agreed 2026-11-30):
--  * cancel_event() is the only way to cancel an event that has bookings. It
--    cancels confirmed bookings and unpaid holds, marks paid bookings
--    refund_pending (full refund, cut-off ignored), records the reason and
--    emails affected members. Refunds are then issued by an admin in
--    /staff/refunds (per booking or "Issue all" per event), never automatically.
--  * A cancelled event with bookings cannot be reopened.
--  * Payments captured after a booking stopped being payable (hold lapsed or
--    event cancelled) are recorded and queued for refund instead of failing.

alter table public.events add column if not exists cancelled_at timestamptz;
alter table public.events add column if not exists cancellation_reason text;
alter table public.event_bookings add column if not exists cancelled_by text;
alter table public.event_bookings drop constraint if exists event_bookings_cancelled_by_check;
alter table public.event_bookings add constraint event_bookings_cancelled_by_check check (cancelled_by is null or cancelled_by in ('member','club','system'));

-- Guard status changes to/from 'cancelled' on events with bookings.
create or replace function public.guard_event_cancellation()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if old.status='cancelled' and new.status<>'cancelled'
     and exists(select 1 from public.event_bookings where event_id=new.id) then
    raise exception 'A cancelled event with bookings cannot be reopened. Create a new event instead.';
  end if;
  if new.status='cancelled' and old.status<>'cancelled'
     and coalesce(current_setting('oneclub.cancelling_event', true),'')<>new.id::text
     and exists(select 1 from public.event_bookings where event_id=new.id and (status='confirmed' or (status='pending_payment' and reservation_expires_at>now()))) then
    raise exception 'This event has bookings. Use "Cancel event" so members are notified and refunds are queued.';
  end if;
  return new;
end; $$;
drop trigger if exists guard_event_cancellation_trigger on public.events;
create trigger guard_event_cancellation_trigger before update of status on public.events
  for each row execute function public.guard_event_cancellation();

-- Emails for club cancellations are now queued by cancel_event().
drop trigger if exists queue_event_cancelled_emails_trigger on public.events;
drop function if exists public.queue_event_cancelled_emails();

create or replace function public.get_event_cancellation_impact(p_event_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare v_result jsonb;
begin
  if not public.can_manage_events() then raise exception 'Event management permission required'; end if;
  select jsonb_build_object(
    'confirmed', count(*) filter (where b.status='confirmed'),
    'paid', count(*) filter (where b.status='confirmed' and b.payment_status='paid'),
    'unpaid_confirmed', count(*) filter (where b.status='confirmed' and b.payment_status<>'paid'),
    'refund_total_paise', coalesce(sum(b.amount_paise) filter (where b.status='confirmed' and b.payment_status='paid'),0),
    'holds', count(*) filter (where b.status='pending_payment'))
  into v_result
  from public.event_bookings b where b.event_id=p_event_id;
  return v_result;
end; $$;

create or replace function public.cancel_event(p_event_id uuid, p_reason text, p_share_reason boolean default false)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_event public.events; v_reason text := trim(coalesce(p_reason,'')); v_impact jsonb; v_confirmed uuid[]; v_id uuid;
begin
  if not public.can_manage_events() then raise exception 'Event management permission required'; end if;
  if char_length(v_reason) not between 3 and 500 then raise exception 'Enter a reason for cancelling this event'; end if;
  select * into v_event from public.events where id=p_event_id for update;
  if not found then raise exception 'Event not found'; end if;
  if v_event.status='cancelled' then raise exception 'This event is already cancelled'; end if;
  if v_event.status='completed' then raise exception 'A completed event cannot be cancelled'; end if;

  v_impact := public.get_event_cancellation_impact(p_event_id);
  select coalesce(array_agg(id),'{}') into v_confirmed from public.event_bookings where event_id=p_event_id and status='confirmed';

  perform set_config('oneclub.cancelling_event', p_event_id::text, true);
  update public.events set status='cancelled', cancelled_at=now(), cancellation_reason=v_reason, updated_at=now() where id=p_event_id;

  update public.event_bookings set status='cancelled', cancelled_by='club', cancelled_at=now(), updated_at=now(),
    reservation_expires_at=null,
    payment_status=case when payment_status='paid' then 'refund_pending' else payment_status end
  where event_id=p_event_id and status in ('confirmed','pending_payment');

  foreach v_id in array v_confirmed loop
    perform public.queue_email('event_cancelled',
      (select u.email from public.event_bookings b join auth.users u on u.id=b.member_id where b.id=v_id),
      public.event_booking_email_payload(v_id) || jsonb_build_object('reason', case when p_share_reason then v_reason end),
      'event_cancelled:'||v_id, 1::smallint);
  end loop;

  insert into public.audit_log(actor_id,action,entity_type,entity_id,details)
  values(auth.uid(),'event.cancelled','event',p_event_id::text,
    jsonb_build_object('title',v_event.title,'reason',v_reason,'reason_shared',coalesce(p_share_reason,false)) || v_impact);
  return v_impact;
end; $$;

-- Members' booking list shows who cancelled (return columns change).
drop function if exists public.get_my_event_bookings();
create function public.get_my_event_bookings()
returns table(
  booking_id uuid,event_id uuid,title text,venue text,starts_at timestamptz,
  guest_names text[],seats integer,status text,amount_paise integer,payment_status text,
  booking_source text,reservation_expires_at timestamptz,cancelled_at timestamptz,
  can_cancel boolean,refund_eligible boolean,cancelled_by text
)
language sql security definer set search_path=public,pg_temp as $$
select b.id,e.id,e.title,e.venue,e.starts_at,
  array(select g.guest_name from public.booking_guests g where g.booking_id=b.id order by g.position),
  b.seats,b.status,b.amount_paise,b.payment_status,b.booking_source,b.reservation_expires_at,b.cancelled_at,
  (b.status in ('pending_payment','confirmed') and now()<e.starts_at),
  (b.booking_source='member_payment' and b.payment_status='paid' and now()<=e.refund_cutoff_at),
  b.cancelled_by
from public.event_bookings b join public.events e on e.id=b.event_id
where b.member_id=auth.uid();
$$;

-- Refund queue gains event id, event status and who cancelled, for grouping.
drop function if exists public.list_refunds_for_admin();
create function public.list_refunds_for_admin()
returns table(
  booking_id uuid, event_id uuid, event_title text, event_cancelled boolean, cancelled_by text,
  member_name text, member_email text, member_number text, amount_paise integer, cancelled_at timestamptz,
  payment_status text, razorpay_payment_id text, razorpay_refund_id text, refund_status text,
  refund_source text, refund_updated_at timestamptz
)
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not exists(select 1 from public.profiles where id=auth.uid() and app_role::text='admin') then
    raise exception 'Administrator permission required';
  end if;
  return query
  select b.id,e.id,e.title,(e.status='cancelled'),b.cancelled_by,p.full_name,u.email::text,p.member_number,b.amount_paise,b.cancelled_at,b.payment_status,
    pa.razorpay_payment_id,rr.razorpay_refund_id,
    coalesce(rr.status,case when b.payment_status='refunded' then 'processed' else 'requested' end),
    rr.source,rr.updated_at
  from public.event_bookings b
  join public.events e on e.id=b.event_id
  join public.profiles p on p.id=b.member_id
  join auth.users u on u.id=b.member_id
  join lateral (
    select x.id,x.razorpay_payment_id from public.payment_attempts x
    where x.booking_id=b.id and x.status='paid' and x.razorpay_payment_id is not null
    order by x.paid_at desc nulls last limit 1
  ) pa on true
  left join public.refund_requests rr on rr.booking_id=b.id
  where b.status='cancelled' and b.payment_status in ('refund_pending','refunded')
  order by coalesce(rr.updated_at,b.cancelled_at) desc;
end; $$;

-- Late payments: same as migration 037's definition except the event branch.
create or replace function public.finalize_razorpay_payment(p_attempt_id uuid,p_payment_id text)
returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare v public.payment_attempts%rowtype;v_tier public.membership_tiers;v_profile public.profiles;v_now timestamptz:=now();v_allocated integer;
begin
 select * into v from public.payment_attempts where id=p_attempt_id for update;if not found then raise exception 'Payment attempt not found';end if;if v.status='paid' then return v.purpose;end if;
 update public.payment_attempts set status='paid',razorpay_payment_id=p_payment_id,paid_at=v_now,updated_at=v_now where id=v.id;
 if v.purpose='membership' then
   perform pg_advisory_xact_lock(hashtext('oneclub-membership-tier-allocation'));select * into v_tier from public.membership_tiers where id=v.membership_tier_id for update;if not found then raise exception 'Payment tier is missing';end if;
   select * into v_profile from public.profiles where id=v.user_id for update;
   if v_profile.membership_state::text='active' then update public.profiles set membership_state='payment_pending',pending_membership_tier_id=v_tier.id,pending_membership_plan=v_tier.code,pending_membership_source='razorpay',updated_at=v_now where id=v.user_id;end if;
   update public.profiles set pending_membership_tier_id=v_tier.id,pending_membership_plan=v_tier.code,pending_membership_source='razorpay',membership_state='active',updated_at=v_now where id=v.user_id and membership_state::text='payment_pending';if not found then raise exception 'Membership is not awaiting payment';end if;
   delete from public.founding_membership_reservations where member_id=v.user_id;
   select count(*) into v_allocated from public.profiles where membership_tier_id=v_tier.id;
   if v_tier.allocation_limit is not null and v_allocated>=v_tier.allocation_limit then update public.membership_tiers set status='sold_out',display_slot=null,updated_at=v_now where id=v_tier.id;end if;
 else update public.event_bookings set status='confirmed',payment_status='paid',reservation_expires_at=null,updated_at=v_now where id=v.booking_id and member_id=v.user_id and status='pending_payment';
   if not found then
     -- Payment captured after the hold lapsed or the event was cancelled: keep the
     -- payment on record and queue a full refund instead of failing.
     update public.event_bookings set payment_status='refund_pending',cancelled_by=coalesce(cancelled_by,'system'),cancelled_at=coalesce(cancelled_at,v_now),updated_at=v_now
       where id=v.booking_id and member_id=v.user_id and status='cancelled' and payment_status in ('unpaid','not_required');
     if not found then raise exception 'Event reservation is no longer payable';end if;
     perform public.queue_email('event_payment_not_completed',(select email from auth.users where id=v.user_id),
       public.event_booking_email_payload(v.booking_id)||jsonb_build_object('refund_amount_paise',v.amount_paise),
       'event_payment_not_completed:'||v.booking_id,1::smallint);
   end if;
 end if;
 return v.purpose;
end $$;

revoke all on function public.guard_event_cancellation() from public, anon, authenticated;
revoke all on function public.get_event_cancellation_impact(uuid), public.cancel_event(uuid,text,boolean),
  public.get_my_event_bookings(), public.list_refunds_for_admin() from public, anon;
grant execute on function public.get_event_cancellation_impact(uuid), public.cancel_event(uuid,text,boolean),
  public.get_my_event_bookings(), public.list_refunds_for_admin() to authenticated;

commit;
