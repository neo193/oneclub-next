begin;

-- Attendance timing (owner, 2026-12-07):
--  * Attendance opens 10 minutes before the scheduled time ("Attended" and
--    "Not the member"); "Did not arrive" only from the scheduled time itself.
--  * If nobody records attendance, the reservation is marked "did not arrive"
--    automatically: visits 1 hour after the scheduled time; stays at the end of
--    the check-in day (midnight IST), since guests can arrive any time that day.
--    The property can still correct an automatic mark through its link, and
--    concierge can correct anything.

alter table public.property_reservations drop constraint if exists property_reservations_attendance_marked_via_check;
alter table public.property_reservations add constraint property_reservations_attendance_marked_via_check
  check (attendance_marked_via in ('link','concierge','auto'));

create or replace function public.reservation_attendance_deadline(p_kind text, p_starts_at timestamptz)
returns timestamptz language sql stable set search_path=public,pg_temp as $$
  select case when p_kind='stay'
    then (((p_starts_at at time zone 'Asia/Kolkata')::date + 1)::timestamp at time zone 'Asia/Kolkata')
    else p_starts_at + interval '1 hour' end;
$$;

create or replace function public.apply_reservation_attendance(p_id uuid, p_outcome text, p_note text, p_via text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_r public.property_reservations; v_strikes integer; v_email text; v_note text := nullif(trim(coalesce(p_note,'')),'');
begin
  select * into v_r from public.property_reservations where id=p_id for update;
  if not found then raise exception 'Reservation not found'; end if;
  if v_r.status not in ('confirmed','completed','attended','no_show') then raise exception 'Attendance can only be recorded for a confirmed reservation'; end if;
  if p_outcome not in ('attended','no_show','misuse') then raise exception 'Unknown attendance outcome'; end if;
  if p_via <> 'auto' then
    if now() < v_r.starts_at - interval '10 minutes' then raise exception 'Attendance opens 10 minutes before the reservation'; end if;
    if p_outcome='no_show' and now() < v_r.starts_at then raise exception '"Did not arrive" can be recorded from the reservation time'; end if;
  end if;
  if p_outcome='misuse' and char_length(coalesce(v_note,'')) < 3 then raise exception 'Describe briefly what happened'; end if;
  if char_length(coalesce(v_note,''))>500 then raise exception 'The note must be 500 characters or fewer'; end if;

  update public.property_reservations set
    status = case when p_outcome='attended' then 'attended' else 'no_show' end,
    misuse_reported = (p_outcome='misuse'), attendance_note=v_note,
    attendance_marked_at=now(), attendance_marked_via=p_via, strike_waived=false, updated_at=now()
  where id=p_id;

  if p_outcome in ('no_show','misuse') then
    v_strikes := public.member_reservation_strikes(v_r.member_id);
    select email into v_email from auth.users where id=v_r.member_id;
    perform public.queue_email('reservation_strike', v_email,
      public.property_reservation_payload(p_id)||jsonb_build_object('outcome',p_outcome,'strikes',v_strikes,'via',p_via),
      'reservation_strike:'||p_id||':'||p_outcome||':'||p_via, 1::smallint);
    if p_outcome='misuse' then
      perform public.queue_staff_email('staff_concierge','staff_reservation_attention',
        public.property_reservation_payload(p_id)||jsonb_build_object('reason','misuse','attendance_note',v_note),
        'staff_reservation_attention:'||p_id||':misuse', 1::smallint);
    end if;
    if v_strikes >= 2 and not exists(select 1 from public.profiles where id=v_r.member_id and reservations_paused_at is not null) then
      update public.profiles set reservations_paused_at=now(),
        reservations_pause_reason=format('%s strikes (latest: %s, %s)', v_strikes, replace(p_outcome,'_','-'), v_r.reference)
      where id=v_r.member_id;
      perform public.queue_email('reservation_access_paused', v_email, public.property_reservation_payload(p_id)||jsonb_build_object('strikes',v_strikes),
        'reservation_access_paused:'||v_r.member_id||':'||extract(epoch from now())::bigint, 1::smallint);
      perform public.queue_staff_email('staff_concierge','staff_reservation_attention',
        public.property_reservation_payload(p_id)||jsonb_build_object('reason','paused','strikes',v_strikes),
        'staff_reservation_attention:'||v_r.member_id||':paused:'||extract(epoch from now())::bigint, 1::smallint);
    end if;
  end if;
end; $$;

-- The property may mark once, or correct an automatic mark.
create or replace function public.mark_reservation_attendance_by_token(p_token text, p_outcome text, p_note text default null)
returns text language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v_id uuid; v_status text; v_via text;
begin
  select id, status, attendance_marked_via into v_id, v_status, v_via from public.property_reservations
  where property_token_hash=encode(digest(coalesce(p_token,''),'sha256'),'hex') and property_token_expires_at>now() for update;
  if v_id is null then raise exception 'This link is invalid or has expired. Please contact the One Club concierge.'; end if;
  if v_status in ('attended','no_show') and coalesce(v_via,'') <> 'auto' then
    raise exception 'Attendance has already been recorded. Please contact the One Club concierge to change it.';
  end if;
  perform public.apply_reservation_attendance(v_id, p_outcome, p_note, 'link');
  insert into public.audit_log(actor_id,action,entity_type,entity_id,details)
  values(null,'property_reservation.attendance_'||p_outcome,'property_reservation',v_id::text,jsonb_build_object('via','link','corrected_auto',coalesce(v_via,'')='auto'));
  return (select status from public.property_reservations where id=v_id);
end; $$;

create or replace function public.get_property_reservation_by_token(p_token text)
returns jsonb language plpgsql stable security definer set search_path=public,extensions,pg_temp as $$
declare v_r public.property_reservations;
begin
  select * into v_r from public.property_reservations
  where property_token_hash=encode(digest(coalesce(p_token,''),'sha256'),'hex') and property_token_expires_at>now();
  if v_r.id is null then return null; end if;
  return public.property_reservation_payload(v_r.id) || jsonb_build_object('status', v_r.status, 'can_respond', v_r.status='requested',
    'can_mark_attendance', (v_r.status in ('confirmed','completed') or (v_r.status in ('attended','no_show') and v_r.attendance_marked_via='auto'))
      and now() >= v_r.starts_at - interval '10 minutes',
    'can_mark_no_show', now() >= v_r.starts_at,
    'attendance_from', v_r.starts_at - interval '10 minutes',
    'attendance_deadline', public.reservation_attendance_deadline(v_r.kind, v_r.starts_at),
    'attendance_auto', v_r.attendance_marked_via='auto',
    'misuse_reported', v_r.misuse_reported, 'attendance_note', v_r.attendance_note,
    'member_active', exists(select 1 from public.profiles p where p.id=v_r.member_id and p.membership_state::text='active'));
end; $$;

-- Lifecycle: unanswered confirmed reservations become automatic no-shows at the deadline.
create or replace function public.process_property_reservations()
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_row record; v_escalated integer:=0; v_expired integer:=0; v_auto integer:=0;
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
    where status in ('confirmed','completed') and public.reservation_attendance_deadline(kind, starts_at) <= now() for update loop
    perform public.apply_reservation_attendance(v_row.id, 'no_show', null, 'auto');
    v_auto:=v_auto+1;
  end loop;
  return jsonb_build_object('escalated',v_escalated,'expired',v_expired,'auto_no_show',v_auto);
end; $$;

-- Run every 5 minutes so automatic no-shows land close to the deadline.
select cron.unschedule(jobid) from cron.job where jobname='oneclub-property-reservations';
select cron.schedule('oneclub-property-reservations','*/5 * * * *','select public.process_property_reservations();');

revoke all on function public.reservation_attendance_deadline(text,timestamptz), public.apply_reservation_attendance(uuid,text,text,text),
  public.process_property_reservations() from public, anon, authenticated;
revoke all on function public.mark_reservation_attendance_by_token(text,text,text), public.get_property_reservation_by_token(text) from public;
grant execute on function public.mark_reservation_attendance_by_token(text,text,text), public.get_property_reservation_by_token(text) to anon, authenticated;

commit;
