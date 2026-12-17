begin;

-- Automatic "no-shows" are no longer strikes (owner decision 2026-12-18).
-- Until partner properties reliably record attendance, a confirmed reservation with nothing recorded by its
-- attendance deadline closes as 'completed' with attendance_marked_via = 'auto' ("attendance not confirmed"):
-- no strike, no email to the member. It appears in the concierge Flags view for review, and the property (via its
-- link) or concierge can still record attended / did not arrive / misuse. Only a no-show recorded by the property or
-- concierge counts as a strike.

-- 1. Strikes never count automatic marks (also covers any automatic no-shows recorded under migration 055).
create or replace function public.member_reservation_strikes(p_member_id uuid)
returns integer language sql stable security definer set search_path=public,pg_temp as $$
  select count(*)::integer from public.property_reservations
  where member_id=p_member_id and not strike_waived and (status='no_show' or misuse_reported)
    and coalesce(attendance_marked_via, '') <> 'auto'
    and starts_at > now() - interval '180 days';
$$;

-- 2. Convert automatic no-shows already recorded into "attendance not confirmed".
update public.property_reservations
  set status='completed', updated_at=now()
  where status='no_show' and attendance_marked_via='auto' and not misuse_reported;

-- Lift any pause that only existed because of automatic marks (strikes now below two).
with lifted as (
  update public.profiles p set reservations_paused_at=null, reservations_pause_reason=null
  where p.reservations_paused_at is not null and public.member_reservation_strikes(p.id) < 2
  returning p.id
)
insert into public.audit_log(actor_id, action, entity_type, entity_id, details)
select null, 'reservations.access_restored_auto_marks', 'member', id::text, jsonb_build_object('reason','automatic no-shows no longer count as strikes (migration 058)')
from lifted;

-- 3. Lifecycle: unrecorded attendance closes the reservation without a strike.
create or replace function public.process_property_reservations()
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_row record; v_escalated integer:=0; v_expired integer:=0; v_unconfirmed integer:=0;
begin
  for v_row in select id from public.property_reservations where status='requested' and response_due_at<=now() and escalated_at is null for update loop
    update public.property_reservations set escalated_at=now(), updated_at=now() where id=v_row.id;
    perform public.queue_staff_email('staff_concierge','staff_reservation_attention',
      public.property_reservation_payload(v_row.id)||jsonb_build_object('reason','overdue'),
      'staff_reservation_attention:'||v_row.id||':overdue', 1::smallint);
    v_escalated:=v_escalated+1;
  end loop;
  for v_row in select id from public.property_reservations where status in ('requested','alternative_proposed') and starts_at<=now() for update loop
    update public.property_reservations set status='expired', property_token_hash=null, updated_at=now() where id=v_row.id;
    perform public.queue_email('reservation_expired', (select u.email from public.property_reservations r join auth.users u on u.id=r.member_id where r.id=v_row.id),
      public.property_reservation_payload(v_row.id), 'reservation_expired:'||v_row.id, 2::smallint);
    v_expired:=v_expired+1;
  end loop;
  for v_row in select id from public.property_reservations
    where (status='confirmed' or (status='completed' and attendance_marked_via is null))
      and public.reservation_attendance_deadline(kind, starts_at) <= now() for update loop
    update public.property_reservations
      set status='completed', attendance_marked_at=now(), attendance_marked_via='auto', attendance_note=null, updated_at=now()
      where id=v_row.id;
    insert into public.audit_log(actor_id, action, entity_type, entity_id)
      values (null, 'property_reservation.attendance_unconfirmed', 'property_reservation', v_row.id::text);
    v_unconfirmed:=v_unconfirmed+1;
  end loop;
  return jsonb_build_object('escalated',v_escalated,'expired',v_expired,'attendance_unconfirmed',v_unconfirmed);
end; $$;

-- 4. Concierge Flags: reservations closed without recorded attendance in the last 30 days.
create or replace function public.list_reservation_flags()
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare v_result jsonb;
begin
  if not public.can_manage_partner_content() then raise exception 'Concierge permission required'; end if;
  with paused as (
    select 'paused' as type, p.id as member_id, p.full_name, p.member_number, p.reservations_paused_at as since,
      coalesce(p.reservations_pause_reason,'Paused') as detail
    from public.profiles p where p.reservations_paused_at is not null
  ), one_strike as (
    select 'strike' as type, p.id, p.full_name, p.member_number, null::timestamptz,
      format('%s strike in the last 180 days', public.member_reservation_strikes(p.id))
    from public.profiles p
    where p.reservations_paused_at is null and public.member_reservation_strikes(p.id) >= 1
  ), unconfirmed as (
    select 'attendance_unconfirmed' as type, r.member_id, p.full_name, p.member_number, r.attendance_marked_at,
      format('%s · %s on %s: the property did not record attendance', r.reference, pp.name,
        to_char(r.starts_at at time zone 'Asia/Kolkata', 'DD Mon YYYY'))
    from public.property_reservations r
    join public.profiles p on p.id=r.member_id
    join public.partner_properties pp on pp.id=r.property_id
    where r.status='completed' and r.attendance_marked_via='auto' and r.starts_at > now() - interval '30 days'
  ), late_cancels as (
    select 'late_cancellations' as type, r.member_id, p.full_name, p.member_number, null::timestamptz,
      format('%s cancellations within 24 hours of the visit in the last 90 days', count(*))
    from public.property_reservations r join public.profiles p on p.id=r.member_id
    where r.status='cancelled' and r.cancelled_by='member' and r.cancelled_at > now() - interval '90 days'
      and r.cancelled_at > r.starts_at - interval '24 hours'
    group by r.member_id, p.full_name, p.member_number having count(*) >= 2
  ), guests as (
    select lower(trim(g)) as guest, r.member_id
    from public.property_reservations r, unnest(r.guest_names) g
    where r.created_at > now() - interval '90 days' and r.status not in ('declined')
  ), repeated as (
    select 'repeated_guest' as type, null::uuid, null::text, null::text, null::timestamptz,
      format('Guest "%s" appears on reservations of %s different members in the last 90 days', min(guest), count(distinct member_id))
    from guests group by guest having count(distinct member_id) >= 3
  )
  select coalesce(jsonb_agg(jsonb_build_object('type',type,'member_id',member_id,'member_name',full_name,'member_number',member_number,'since',since,'detail',detail)),'[]'::jsonb)
  into v_result
  from (select * from paused union all select * from one_strike union all select * from unconfirmed
        union all select * from late_cancels union all select * from repeated) f;
  return v_result;
end; $$;

revoke all on function public.member_reservation_strikes(uuid), public.process_property_reservations() from public, anon, authenticated;
revoke all on function public.list_reservation_flags() from public, anon;
grant execute on function public.list_reservation_flags() to authenticated;

commit;
