begin;

-- Phase 3 transactional email: booking confirmed, booking cancelled by the
-- member, refund processed and event cancelled by the club. See 047 for the
-- outbox. Booking triggers are deferred to commit so guest rows and final
-- statuses written later in the same transaction are included.

create or replace function public.event_booking_email_payload(p_booking_id uuid)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  select jsonb_build_object(
    'full_name', p.full_name, 'event_title', e.title, 'starts_at', e.starts_at, 'venue', e.venue,
    'seats', b.seats, 'amount_paise', b.amount_paise, 'payment_status', b.payment_status,
    'reference', upper(left(b.id::text, 8)),
    'guests', coalesce((select jsonb_agg(g.guest_name order by g.position) from public.booking_guests g where g.booking_id=b.id), '[]'::jsonb))
  from public.event_bookings b join public.events e on e.id=b.event_id join public.profiles p on p.id=b.member_id
  where b.id=p_booking_id;
$$;

create or replace function public.queue_event_booking_emails()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_booking public.event_bookings; v_email text;
begin
  begin
    select * into v_booking from public.event_bookings where id=new.id;
    if not found then return null; end if;
    select email into v_email from auth.users where id=v_booking.member_id;
    if v_booking.status='confirmed' then
      perform public.queue_email('event_booking_confirmed', v_email, public.event_booking_email_payload(v_booking.id),
        'event_booking_confirmed:'||v_booking.id, 1::smallint);
    elsif v_booking.status='cancelled' and tg_op='UPDATE' and old.status='confirmed'
      and not exists(select 1 from public.events e where e.id=v_booking.event_id and e.status='cancelled') then
      perform public.queue_email('event_booking_cancelled', v_email, public.event_booking_email_payload(v_booking.id),
        'event_booking_cancelled:'||v_booking.id, 2::smallint);
    end if;
  exception when others then
    raise warning 'Event booking email could not be queued: %', sqlerrm;
  end;
  return null;
end; $$;
drop trigger if exists queue_event_booking_emails_trigger on public.event_bookings;
create constraint trigger queue_event_booking_emails_trigger after insert or update of status on public.event_bookings
  deferrable initially deferred for each row execute function public.queue_event_booking_emails();

create or replace function public.queue_refund_processed_email()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_member uuid;
begin
  begin
    if new.status='processed' and (tg_op='INSERT' or old.status is distinct from 'processed') then
      select member_id into v_member from public.event_bookings where id=new.booking_id;
      perform public.queue_email('event_refund_processed', (select email from auth.users where id=v_member),
        public.event_booking_email_payload(new.booking_id) || jsonb_build_object('refund_amount_paise', new.amount_paise, 'refund_id', new.razorpay_refund_id),
        'event_refund_processed:'||new.booking_id, 1::smallint);
    end if;
  exception when others then
    raise warning 'Refund email could not be queued: %', sqlerrm;
  end;
  return null;
end; $$;
drop trigger if exists queue_refund_processed_email_trigger on public.refund_requests;
create trigger queue_refund_processed_email_trigger after insert or update of status on public.refund_requests
  for each row execute function public.queue_refund_processed_email();

create or replace function public.queue_event_cancelled_emails()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_row record;
begin
  begin
    if new.status='cancelled' and old.status is distinct from 'cancelled' then
      for v_row in
        select b.id, u.email from public.event_bookings b join auth.users u on u.id=b.member_id
        where b.event_id=new.id and b.status='confirmed'
      loop
        perform public.queue_email('event_cancelled', v_row.email, public.event_booking_email_payload(v_row.id),
          'event_cancelled:'||v_row.id, 1::smallint);
      end loop;
    end if;
  exception when others then
    raise warning 'Event cancellation emails could not be queued: %', sqlerrm;
  end;
  return null;
end; $$;
drop trigger if exists queue_event_cancelled_emails_trigger on public.events;
create trigger queue_event_cancelled_emails_trigger after update of status on public.events
  for each row execute function public.queue_event_cancelled_emails();

revoke all on function public.event_booking_email_payload(uuid), public.queue_event_booking_emails(),
  public.queue_refund_processed_email(), public.queue_event_cancelled_emails() from public, anon, authenticated;

commit;
