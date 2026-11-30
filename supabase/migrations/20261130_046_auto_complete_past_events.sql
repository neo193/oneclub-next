begin;

-- Published events move to 'completed' from the day after the event
-- (calendar days in Asia/Kolkata), so an event on 31 Dec completes at
-- 00:00 IST on 1 Jan. Runs hourly via pg_cron and whenever staff load the
-- event list, so the list is never stale.
create or replace function public.complete_past_events()
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare v_count integer;
begin
  update public.events set status='completed', updated_at=now()
  where status='published'
    and (starts_at at time zone 'Asia/Kolkata')::date < (now() at time zone 'Asia/Kolkata')::date;
  get diagnostics v_count = row_count;
  return v_count;
end; $$;

create or replace function public.list_events_for_management()
returns table(id uuid,title text,description text,venue text,starts_at timestamptz,booking_closes_at timestamptz,refund_cutoff_at timestamptz,capacity integer,price_paise integer,max_guests_per_member integer,pricing_model text,status text,booked_seats integer,held_seats integer,audience text,short_summary text)
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not public.can_manage_events() then raise exception 'Event management permission required'; end if;
  perform public.complete_past_events();
  return query select e.id,e.title,e.description,e.venue,e.starts_at,e.booking_closes_at,e.refund_cutoff_at,e.capacity,e.price_paise,e.max_guests_per_member,e.pricing_model,e.status,
    coalesce(sum(b.seats) filter(where b.status='confirmed'),0)::integer,
    coalesce(sum(b.seats) filter(where b.status='pending_payment' and b.reservation_expires_at>now()),0)::integer,e.audience,e.short_summary
  from public.events e left join public.event_bookings b on b.event_id=e.id group by e.id order by e.starts_at desc;
end; $$;

-- Complete anything already overdue, then keep it up to date hourly.
select public.complete_past_events();
select cron.unschedule(jobid) from cron.job where jobname='oneclub-event-completion';
select cron.schedule('oneclub-event-completion','5 * * * *','select public.complete_past_events();');

revoke all on function public.complete_past_events() from public,anon,authenticated;
revoke all on function public.list_events_for_management() from public,anon;
grant execute on function public.list_events_for_management() to authenticated;

commit;
