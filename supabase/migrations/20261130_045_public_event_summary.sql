begin;

-- Optional short public summary for each event, used on the public event card
-- (home page and /events).
alter table public.events add column if not exists short_summary text;
alter table public.events drop constraint if exists events_short_summary_check;
alter table public.events add constraint events_short_summary_check
  check (short_summary is null or char_length(trim(short_summary)) between 10 and 160);

-- Saved after save_event, the same way set_event_audience is.
create or replace function public.set_event_short_summary(p_event_id uuid, p_short_summary text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_summary text:=nullif(trim(coalesce(p_short_summary,'')),'');
begin
  if not public.can_manage_events() then raise exception 'Event management permission required'; end if;
  if v_summary is not null and char_length(v_summary) not between 10 and 160 then raise exception 'Short summary must be between 10 and 160 characters, or left blank'; end if;
  update public.events set short_summary=v_summary,updated_at=now() where id=p_event_id;
  if not found then raise exception 'Event not found'; end if;
end; $$;

-- Staff list gains short_summary (return columns change, so drop first).
drop function if exists public.list_events_for_management();
create function public.list_events_for_management()
returns table(id uuid,title text,description text,venue text,starts_at timestamptz,booking_closes_at timestamptz,refund_cutoff_at timestamptz,capacity integer,price_paise integer,max_guests_per_member integer,pricing_model text,status text,booked_seats integer,held_seats integer,audience text,short_summary text)
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not public.can_manage_events() then raise exception 'Event management permission required'; end if;
  return query select e.id,e.title,e.description,e.venue,e.starts_at,e.booking_closes_at,e.refund_cutoff_at,e.capacity,e.price_paise,e.max_guests_per_member,e.pricing_model,e.status,
    coalesce(sum(b.seats) filter(where b.status='confirmed'),0)::integer,
    coalesce(sum(b.seats) filter(where b.status='pending_payment' and b.reservation_expires_at>now()),0)::integer,e.audience,e.short_summary
  from public.events e left join public.event_bookings b on b.event_id=e.id group by e.id order by e.starts_at desc;
end; $$;

-- Public teaser for the next published event. Adds the start (shown as a date
-- only) and audience; summary falls back to the description. Price, time,
-- capacity, availability and booking/refund deadlines stay private.
drop function if exists public.get_public_upcoming_event();
create function public.get_public_upcoming_event()
returns table(title text, summary text, venue text, starts_at timestamptz, audience text)
language sql stable security definer
set search_path = public, pg_temp
as $$
  select e.title::text, coalesce(e.short_summary, e.description)::text, e.venue::text, e.starts_at, e.audience::text
  from public.events e
  where e.status::text = 'published' and e.starts_at > now()
  order by e.starts_at asc, e.id asc
  limit 1;
$$;

revoke all on function public.set_event_short_summary(uuid,text), public.list_events_for_management() from public, anon;
grant execute on function public.set_event_short_summary(uuid,text), public.list_events_for_management() to authenticated;
revoke all on function public.get_public_upcoming_event() from public, anon;
grant execute on function public.get_public_upcoming_event() to anon, authenticated;

commit;
