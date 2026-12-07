begin;

-- Partner reservations, Phase B (design agreed 2026-12-01):
--  * Digital membership card with a short-lived QR "pass" (90 seconds), so a
--    screenshot or forwarded image stops working. Properties scan it and see the
--    member's name, number, status and their reservations around today.
--  * Properties (via their private link) or concierge record attendance:
--    attended, no-show, or "not the member" (misuse).
--  * Strikes: a no-show or misuse within the last 180 days counts, unless
--    concierge waives it. Two strikes pause the member's reservation access
--    until concierge restores it.

-- 1. Attendance on reservations --------------------------------------------------
alter table public.property_reservations drop constraint if exists property_reservations_status_check;
alter table public.property_reservations add constraint property_reservations_status_check
  check (status in ('requested','alternative_proposed','confirmed','declined','cancelled','expired','completed','attended','no_show'));
alter table public.property_reservations add column if not exists misuse_reported boolean not null default false;
alter table public.property_reservations add column if not exists attendance_note text check (char_length(attendance_note) <= 500);
alter table public.property_reservations add column if not exists attendance_marked_at timestamptz;
alter table public.property_reservations add column if not exists attendance_marked_via text check (attendance_marked_via in ('link','concierge'));
alter table public.property_reservations add column if not exists strike_waived boolean not null default false;

-- 2. Reservation access pause on profiles ------------------------------------------
alter table public.profiles add column if not exists reservations_paused_at timestamptz;
alter table public.profiles add column if not exists reservations_pause_reason text;

create or replace function public.member_reservation_strikes(p_member_id uuid)
returns integer language sql stable security definer set search_path=public,pg_temp as $$
  select count(*)::integer from public.property_reservations
  where member_id=p_member_id and not strike_waived and (status='no_show' or misuse_reported)
    and starts_at > now() - interval '180 days';
$$;

-- New requests are refused while access is paused (all request paths insert here).
create or replace function public.guard_paused_reservation_access()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if exists(select 1 from public.profiles where id=new.member_id and reservations_paused_at is not null) then
    raise exception 'Your reservation access is paused after missed or misused reservations. Please contact concierge through Support.';
  end if;
  return new;
end; $$;
drop trigger if exists guard_paused_reservation_access_trigger on public.property_reservations;
create trigger guard_paused_reservation_access_trigger before insert on public.property_reservations
  for each row execute function public.guard_paused_reservation_access();

-- Shared by the property link and concierge. outcome: attended | no_show | misuse.
create or replace function public.apply_reservation_attendance(p_id uuid, p_outcome text, p_note text, p_via text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_r public.property_reservations; v_strikes integer; v_email text; v_note text := nullif(trim(coalesce(p_note,'')),'');
begin
  select * into v_r from public.property_reservations where id=p_id for update;
  if not found then raise exception 'Reservation not found'; end if;
  if v_r.status not in ('confirmed','completed','attended','no_show') then raise exception 'Attendance can only be recorded for a confirmed reservation'; end if;
  if now() < v_r.starts_at - interval '2 hours' then raise exception 'Attendance can be recorded from two hours before the reservation'; end if;
  if p_outcome not in ('attended','no_show','misuse') then raise exception 'Unknown attendance outcome'; end if;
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
      public.property_reservation_payload(p_id)||jsonb_build_object('outcome',p_outcome,'strikes',v_strikes),
      'reservation_strike:'||p_id||':'||p_outcome, 1::smallint);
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

create or replace function public.mark_reservation_attendance_by_token(p_token text, p_outcome text, p_note text default null)
returns text language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v_id uuid; v_status text;
begin
  select id, status into v_id, v_status from public.property_reservations
  where property_token_hash=encode(digest(coalesce(p_token,''),'sha256'),'hex') and property_token_expires_at>now() for update;
  if v_id is null then raise exception 'This link is invalid or has expired. Please contact the One Club concierge.'; end if;
  if v_status in ('attended','no_show') then raise exception 'Attendance has already been recorded. Please contact the One Club concierge to change it.'; end if;
  perform public.apply_reservation_attendance(v_id, p_outcome, p_note, 'link');
  insert into public.audit_log(actor_id,action,entity_type,entity_id,details)
  values(null,'property_reservation.attendance_'||p_outcome,'property_reservation',v_id::text,jsonb_build_object('via','link'));
  return (select status from public.property_reservations where id=v_id);
end; $$;

-- The property link page now also shows attendance.
create or replace function public.get_property_reservation_by_token(p_token text)
returns jsonb language plpgsql stable security definer set search_path=public,extensions,pg_temp as $$
declare v_r public.property_reservations;
begin
  select * into v_r from public.property_reservations
  where property_token_hash=encode(digest(coalesce(p_token,''),'sha256'),'hex') and property_token_expires_at>now();
  if v_r.id is null then return null; end if;
  return public.property_reservation_payload(v_r.id) || jsonb_build_object('status', v_r.status, 'can_respond', v_r.status='requested',
    'can_mark_attendance', v_r.status in ('confirmed','completed') and now() >= v_r.starts_at - interval '2 hours',
    'attendance_from', v_r.starts_at - interval '2 hours', 'misuse_reported', v_r.misuse_reported, 'attendance_note', v_r.attendance_note,
    'member_active', exists(select 1 from public.profiles p where p.id=v_r.member_id and p.membership_state::text='active'));
end; $$;

-- 3. Digital card passes --------------------------------------------------------
create table if not exists public.member_card_passes (
  token_hash text primary key,
  member_id uuid not null references public.profiles(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists member_card_passes_expiry_idx on public.member_card_passes(expires_at);
alter table public.member_card_passes enable row level security;
revoke all on table public.member_card_passes from public, anon, authenticated;

create or replace function public.issue_my_card_pass()
returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v_token text := encode(gen_random_bytes(24),'hex'); v_expires timestamptz := now() + interval '90 seconds';
begin
  if not exists(select 1 from public.profiles where id=auth.uid() and app_role::text='member' and membership_state::text='active' and deleted_at is null) then
    raise exception 'An active membership is required to show your card';
  end if;
  delete from public.member_card_passes where expires_at < now() - interval '1 day';
  insert into public.member_card_passes(token_hash, member_id, expires_at) values (encode(digest(v_token,'sha256'),'hex'), auth.uid(), v_expires);
  return jsonb_build_object('token', v_token, 'expires_at', v_expires);
end; $$;

-- Anonymous: what a property sees after scanning the QR.
create or replace function public.verify_member_card(p_pass text)
returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v_member uuid; v_expires timestamptz; v_p public.profiles; v_since timestamptz; v_tier text;
begin
  select member_id, expires_at into v_member, v_expires from public.member_card_passes
  where token_hash=encode(digest(coalesce(p_pass,''),'sha256'),'hex');
  if v_member is null then return jsonb_build_object('valid', false, 'reason', 'unknown'); end if;
  if v_expires <= now() then return jsonb_build_object('valid', false, 'reason', 'expired'); end if;
  select * into v_p from public.profiles where id=v_member;
  select name into v_tier from public.membership_tiers where id=v_p.membership_tier_id;
  select min(starts_at) into v_since from public.membership_terms where member_id=v_member;
  insert into public.audit_log(actor_id,action,entity_type,entity_id,details) values(null,'member_card.verified','member',v_member::text,'{}'::jsonb);
  return jsonb_build_object('valid', v_p.membership_state::text='active' and v_p.deleted_at is null, 'reason', case when v_p.membership_state::text='active' then null else 'inactive' end,
    'member_name', v_p.full_name, 'member_number', v_p.member_number, 'founding_sequence', v_p.founding_member_sequence,
    'tier_name', v_tier, 'membership_state', v_p.membership_state::text, 'member_since', coalesce(v_since, v_p.membership_started_at),
    'reservations', coalesce((select jsonb_agg(jsonb_build_object('reference', r.reference, 'property_name', pp.name, 'partner_name', pa.name,
        'kind', r.kind, 'starts_at', r.starts_at, 'ends_at', r.ends_at, 'guests', to_jsonb(r.guest_names), 'rooms', r.rooms, 'service', r.service) order by r.starts_at)
      from public.property_reservations r join public.partner_properties pp on pp.id=r.property_id join public.partners pa on pa.id=pp.partner_id
      where r.member_id=v_member and r.status in ('confirmed','completed','attended')
        and r.starts_at < now() + interval '1 day' and coalesce(r.ends_at, r.starts_at) > now() - interval '1 day'), '[]'::jsonb));
end; $$;

-- 4. Concierge ------------------------------------------------------------------------
create or replace function public.concierge_mark_reservation_attendance(p_id uuid, p_outcome text, p_note text default null)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not public.can_manage_partner_content() then raise exception 'Concierge permission required'; end if;
  perform public.apply_reservation_attendance(p_id, p_outcome, p_note, 'concierge');
  insert into public.audit_log(actor_id,action,entity_type,entity_id,details)
  values(auth.uid(),'property_reservation.attendance_'||p_outcome,'property_reservation',p_id::text,jsonb_build_object('via','concierge','note',p_note));
end; $$;

create or replace function public.concierge_waive_reservation_strike(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not public.can_manage_partner_content() then raise exception 'Concierge permission required'; end if;
  if char_length(trim(coalesce(p_reason,''))) < 3 then raise exception 'Enter a reason for waiving this strike'; end if;
  update public.property_reservations set strike_waived=true, updated_at=now() where id=p_id and (status='no_show' or misuse_reported);
  if not found then raise exception 'This reservation has no strike to waive'; end if;
  insert into public.audit_log(actor_id,action,entity_type,entity_id,details)
  values(auth.uid(),'property_reservation.strike_waived','property_reservation',p_id::text,jsonb_build_object('reason',trim(p_reason)));
end; $$;

create or replace function public.concierge_restore_reservation_access(p_member_id uuid, p_reason text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not public.can_manage_partner_content() then raise exception 'Concierge permission required'; end if;
  if char_length(trim(coalesce(p_reason,''))) < 3 then raise exception 'Enter a reason for restoring access'; end if;
  update public.profiles set reservations_paused_at=null, reservations_pause_reason=null where id=p_member_id and reservations_paused_at is not null;
  if not found then raise exception 'This member''s reservation access is not paused'; end if;
  -- Start afresh: the strikes that caused the pause no longer count.
  update public.property_reservations set strike_waived=true, updated_at=now()
  where member_id=p_member_id and (status='no_show' or misuse_reported) and not strike_waived;
  perform public.queue_email('reservation_access_restored', (select email from auth.users where id=p_member_id),
    jsonb_build_object('member_name', (select full_name from public.profiles where id=p_member_id)),
    'reservation_access_restored:'||p_member_id||':'||extract(epoch from now())::bigint, 1::smallint);
  insert into public.audit_log(actor_id,action,entity_type,entity_id,details)
  values(auth.uid(),'member.reservation_access_restored','member',p_member_id::text,jsonb_build_object('reason',trim(p_reason)));
end; $$;

-- Concierge list gains attendance, strikes and pause state (return columns change).
drop function if exists public.list_property_reservations_for_concierge();
create function public.list_property_reservations_for_concierge()
returns table(id uuid, reference text, status text, kind text, property_name text, partner_name text,
  property_email text, property_phone text, member_id uuid, member_name text, member_number text, member_email text, member_phone text,
  starts_at timestamptz, ends_at timestamptz, rooms integer, service text, guest_names text[], note text,
  proposed_starts_at timestamptz, proposed_ends_at timestamptz, property_note text, decline_reason text,
  response_due_at timestamptz, escalated_at timestamptz, responded_via text, cancelled_by text, cancellation_reason text,
  created_at timestamptz, overdue boolean, misuse_reported boolean, attendance_note text, attendance_marked_via text,
  strike_waived boolean, member_strikes integer, member_paused boolean)
language plpgsql stable security definer set search_path=public,pg_temp as $$
#variable_conflict use_column
begin
  if not public.can_manage_partner_content() then raise exception 'Concierge permission required'; end if;
  return query select r.id, r.reference, r.status, r.kind, pp.name::text, pa.name::text, pp.reservation_email::text, pp.reservation_phone::text,
    r.member_id, pr.full_name::text, pr.member_number::text, u.email::text, pr.phone::text, r.starts_at, r.ends_at, r.rooms, r.service, r.guest_names, r.note,
    r.proposed_starts_at, r.proposed_ends_at, r.property_note, r.decline_reason, r.response_due_at, r.escalated_at, r.responded_via,
    r.cancelled_by, r.cancellation_reason, r.created_at, (r.status='requested' and r.response_due_at<=now()),
    r.misuse_reported, r.attendance_note, r.attendance_marked_via, r.strike_waived,
    public.member_reservation_strikes(r.member_id), (pr.reservations_paused_at is not null)
  from public.property_reservations r join public.partner_properties pp on pp.id=r.property_id join public.partners pa on pa.id=pp.partner_id
  join public.profiles pr on pr.id=r.member_id left join auth.users u on u.id=r.member_id
  order by r.created_at asc;
end; $$;

-- Flags for concierge review (nothing here acts automatically).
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
  from (select * from paused union all select * from one_strike union all select * from late_cancels union all select * from repeated) f;
  return v_result;
end; $$;

-- Member's own standing, shown on /portal/reservations.
create or replace function public.get_my_reservation_access()
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  select jsonb_build_object('paused', p.reservations_paused_at is not null, 'paused_at', p.reservations_paused_at,
    'strikes', public.member_reservation_strikes(p.id))
  from public.profiles p where p.id=auth.uid();
$$;
revoke all on function public.get_my_reservation_access() from public, anon;
grant execute on function public.get_my_reservation_access() to authenticated;

-- Grants ---------------------------------------------------------------------------
revoke all on function public.member_reservation_strikes(uuid), public.guard_paused_reservation_access(),
  public.apply_reservation_attendance(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.mark_reservation_attendance_by_token(text,text,text), public.get_property_reservation_by_token(text),
  public.verify_member_card(text) from public;
grant execute on function public.mark_reservation_attendance_by_token(text,text,text), public.get_property_reservation_by_token(text),
  public.verify_member_card(text) to anon, authenticated;
revoke all on function public.issue_my_card_pass(), public.concierge_mark_reservation_attendance(uuid,text,text),
  public.concierge_waive_reservation_strike(uuid,text), public.concierge_restore_reservation_access(uuid,text),
  public.list_property_reservations_for_concierge(), public.list_reservation_flags() from public, anon;
grant execute on function public.issue_my_card_pass(), public.concierge_mark_reservation_attendance(uuid,text,text),
  public.concierge_waive_reservation_strike(uuid,text), public.concierge_restore_reservation_access(uuid,text),
  public.list_property_reservations_for_concierge(), public.list_reservation_flags() to authenticated;

commit;
