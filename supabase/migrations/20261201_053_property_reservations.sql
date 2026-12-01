begin;

-- Partner property reservations, Phase A (design agreed 2026-12-01).
-- Replaces the parked itinerary design (migration 024, untouched). One request =
-- one property and one visit. Members request; the property answers through a
-- private emailed link (no account) or concierge records the answer after a
-- phone call. No money passes through One Club. Kinds:
--   stay  - check-in / check-out date and time, rooms, guests
--   visit - date and time (day visit, appointment, session), optional service
-- A property can accept stays, visits or both (property.visit_types).
-- Phase B will add arrival verification, attended / no-show and strikes.

-- 1. Property settings -------------------------------------------------------
alter table public.partner_properties add column if not exists visit_types text[] not null default '{}';
alter table public.partner_properties add column if not exists max_guests integer not null default 0;
alter table public.partner_properties drop constraint if exists partner_properties_visit_types_check;
alter table public.partner_properties add constraint partner_properties_visit_types_check
  check (visit_types <@ array['stay','visit']::text[]);
alter table public.partner_properties drop constraint if exists partner_properties_max_guests_check;
alter table public.partner_properties add constraint partner_properties_max_guests_check check (max_guests between 0 and 10);

create or replace function public.set_property_reservation_settings(p_property_id uuid, p_visit_types text[], p_max_guests integer)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_types text[] := coalesce((select array_agg(distinct t order by t) from unnest(coalesce(p_visit_types,'{}')) t where t in ('stay','visit')),'{}');
begin
  if not public.can_manage_partner_content() then raise exception 'Partner and benefit management permission required'; end if;
  if coalesce(p_max_guests,0) not between 0 and 10 then raise exception 'Guests per reservation must be between 0 and 10'; end if;
  if cardinality(v_types)>0 and not exists(select 1 from public.partner_properties where id=p_property_id and (reservation_email is not null or reservation_phone is not null)) then
    raise exception 'Add a reservation email or phone before accepting reservations';
  end if;
  update public.partner_properties set visit_types=v_types, max_guests=coalesce(p_max_guests,0), updated_at=now() where id=p_property_id;
  if not found then raise exception 'Location not found'; end if;
end; $$;

create or replace function public.list_partner_properties_for_management()
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_result jsonb;
begin
  if not public.can_manage_partner_content() then raise exception 'Partner and benefit management permission required'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',pp.id,'partner_id',pp.partner_id,'partner_name',p.name,'name',pp.name,'slug',pp.slug,
    'address',pp.address,'status',pp.status,'is_primary',pp.is_primary,'reservation_email',pp.reservation_email,'reservation_phone',pp.reservation_phone,
    'visit_types',to_jsonb(pp.visit_types),'max_guests',pp.max_guests,'created_at',pp.created_at,'updated_at',pp.updated_at)
    order by p.name,pp.is_primary desc,pp.name),'[]'::jsonb) into v_result
  from public.partner_properties pp join public.partners p on p.id=pp.partner_id;
  return v_result;
end; $$;

-- 2. Reservations ------------------------------------------------------------
create table if not exists public.property_reservations (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  member_id uuid not null references public.profiles(id) on delete restrict,
  property_id uuid not null references public.partner_properties(id) on delete restrict,
  kind text not null check (kind in ('stay','visit')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  rooms integer check (rooms between 1 and 10),
  service text check (char_length(service) <= 120),
  guest_names text[] not null default '{}',
  note text check (char_length(note) <= 500),
  status text not null default 'requested' check (status in ('requested','alternative_proposed','confirmed','declined','cancelled','expired','completed')),
  proposed_starts_at timestamptz,
  proposed_ends_at timestamptz,
  property_note text check (char_length(property_note) <= 500),
  decline_reason text check (char_length(decline_reason) <= 300),
  responded_at timestamptz,
  responded_via text check (responded_via in ('link','concierge')),
  response_due_at timestamptz not null,
  escalated_at timestamptz,
  property_token_hash text unique,
  property_token_expires_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by text check (cancelled_by in ('member','club')),
  cancellation_reason text check (char_length(cancellation_reason) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint property_reservations_shape check (
    (kind='stay' and ends_at is not null and ends_at > starts_at and rooms is not null)
    or (kind='visit' and ends_at is null and rooms is null))
);
create index if not exists property_reservations_member_idx on public.property_reservations(member_id, starts_at);
create index if not exists property_reservations_status_idx on public.property_reservations(status, response_due_at);
alter table public.property_reservations enable row level security;
revoke all on table public.property_reservations from public, anon, authenticated;

-- Shared email payload for a reservation.
create or replace function public.property_reservation_payload(p_id uuid)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  select jsonb_build_object('reference',r.reference,'kind',r.kind,'property_name',pp.name,'partner_name',pa.name,'address',pp.address,
    'property_phone',pp.reservation_phone,'member_name',pr.full_name,'member_number',pr.member_number,
    'starts_at',r.starts_at,'ends_at',r.ends_at,'rooms',r.rooms,'service',r.service,'guests',to_jsonb(r.guest_names),'note',r.note,
    'proposed_starts_at',r.proposed_starts_at,'proposed_ends_at',r.proposed_ends_at,'property_note',r.property_note,
    'decline_reason',r.decline_reason,'cancellation_reason',r.cancellation_reason,'response_due_at',r.response_due_at)
  from public.property_reservations r join public.partner_properties pp on pp.id=r.property_id
  join public.partners pa on pa.id=pp.partner_id join public.profiles pr on pr.id=r.member_id where r.id=p_id;
$$;

-- Issues a fresh private link for the property and emails it (or alerts
-- concierge when the property has no email). Raw token only in the outbox.
create or replace function public.issue_property_reservation_link(p_id uuid)
returns void language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v_token text := encode(gen_random_bytes(32),'hex'); v_email text; v_r public.property_reservations;
begin
  select * into v_r from public.property_reservations where id=p_id;
  update public.property_reservations set property_token_hash=encode(digest(v_token,'sha256'),'hex'),
    property_token_expires_at=coalesce(v_r.ends_at,v_r.starts_at)+interval '3 days', updated_at=now() where id=p_id;
  select pp.reservation_email into v_email from public.partner_properties pp where pp.id=v_r.property_id;
  if v_email is null then
    update public.property_reservations set escalated_at=coalesce(escalated_at,now()) where id=p_id;
    perform public.queue_staff_email('staff_concierge','staff_reservation_attention',
      public.property_reservation_payload(p_id)||jsonb_build_object('reason','no_email'),
      'staff_reservation_attention:'||p_id||':no_email', 1::smallint);
    return;
  end if;
  perform public.queue_email('property_reservation_request', v_email,
    public.property_reservation_payload(p_id)||jsonb_build_object('token',v_token,'_wipe_after_send',jsonb_build_array('token')),
    format('property_reservation_request:%s:%s', p_id, extract(epoch from clock_timestamp())::bigint), 1::smallint);
end; $$;

-- 3. Member functions --------------------------------------------------------
create or replace function public.get_reservable_properties()
returns table(property_id uuid, property_name text, partner_name text, category text, address text, visit_types text[], max_guests integer)
language plpgsql stable security definer set search_path=public,pg_temp as $$
#variable_conflict use_column
begin
  if not exists(select 1 from public.profiles where id=auth.uid() and app_role::text='member' and membership_state::text='active') then
    raise exception 'An active membership is required to make reservations';
  end if;
  return query select pp.id, pp.name::text, pa.name::text, pa.category::text, pp.address::text, pp.visit_types, pp.max_guests
  from public.partner_properties pp join public.partners pa on pa.id=pp.partner_id
  where pp.status='active' and pa.status='active' and cardinality(pp.visit_types)>0
  order by pa.name, pp.is_primary desc, pp.name;
end; $$;

create or replace function public.request_property_reservation(
  p_property_id uuid, p_kind text, p_starts_at timestamptz, p_ends_at timestamptz, p_rooms integer,
  p_service text, p_guest_names text[], p_note text)
returns text language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v_property public.partner_properties; v_guests text[]; v_ref text; v_id uuid; v_due timestamptz; v_alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  if not exists(select 1 from public.profiles where id=auth.uid() and app_role::text='member' and membership_state::text='active') then
    raise exception 'An active membership is required to make reservations';
  end if;
  select pp.* into v_property from public.partner_properties pp join public.partners pa on pa.id=pp.partner_id
    where pp.id=p_property_id and pp.status='active' and pa.status='active';
  if not found then raise exception 'This property is not accepting reservations'; end if;
  if p_kind not in ('stay','visit') or not (p_kind = any(v_property.visit_types)) then
    raise exception 'This property does not accept % reservations', case when p_kind='stay' then 'stay' else 'visit' end;
  end if;
  if p_starts_at is null or p_starts_at < now() + interval '1 hour' then raise exception 'Choose a time at least one hour from now'; end if;
  if p_starts_at > now() + interval '180 days' then raise exception 'Reservations can be requested up to 180 days ahead'; end if;
  if p_kind='stay' then
    if p_ends_at is null or p_ends_at <= p_starts_at then raise exception 'Check-out must be after check-in'; end if;
    if p_ends_at > p_starts_at + interval '30 days' then raise exception 'A stay can be at most 30 nights'; end if;
    if coalesce(p_rooms,0) not between 1 and 10 then raise exception 'Rooms must be between 1 and 10'; end if;
  end if;
  v_guests := coalesce((select array_agg(trim(g)) from unnest(coalesce(p_guest_names,'{}')) g where trim(g)<>''),'{}');
  if cardinality(v_guests) > v_property.max_guests then
    raise exception 'This property allows up to % % per reservation', v_property.max_guests, case when v_property.max_guests=1 then 'guest' else 'guests' end;
  end if;
  if exists(select 1 from unnest(v_guests) g where char_length(g)>100) then raise exception 'Guest names must be 100 characters or fewer'; end if;
  if char_length(coalesce(p_note,''))>500 then raise exception 'The note must be 500 characters or fewer'; end if;
  if char_length(coalesce(p_service,''))>120 then raise exception 'The service description must be 120 characters or fewer'; end if;

  -- Limits agreed 2026-12-01: 2 upcoming stays, 4 upcoming visits, no overlapping stays.
  if (select count(*) from public.property_reservations where member_id=auth.uid() and kind=p_kind
      and status in ('requested','alternative_proposed','confirmed') and starts_at>now()) >= (case when p_kind='stay' then 2 else 4 end) then
    raise exception 'You already have the maximum number of upcoming % (%)', case when p_kind='stay' then 'stays' else 'visits' end, case when p_kind='stay' then 2 else 4 end;
  end if;
  if p_kind='stay' and exists(select 1 from public.property_reservations where member_id=auth.uid() and kind='stay'
      and status in ('requested','alternative_proposed','confirmed') and tstzrange(starts_at,ends_at) && tstzrange(p_starts_at,p_ends_at)) then
    raise exception 'This stay overlaps another stay you have requested';
  end if;
  if exists(select 1 from public.property_reservations where member_id=auth.uid() and property_id=p_property_id
      and status in ('requested','alternative_proposed','confirmed') and starts_at=p_starts_at) then
    raise exception 'You have already requested this property at this time';
  end if;

  loop
    v_ref := 'R-'||(select string_agg(substr(v_alphabet, 1+floor(random()*length(v_alphabet))::int, 1), '') from generate_series(1,6));
    exit when not exists(select 1 from public.property_reservations where reference=v_ref);
  end loop;
  v_due := least(now() + case when p_kind='stay' then interval '24 hours' else interval '4 hours' end,
                 greatest(p_starts_at - interval '2 hours', now() + interval '30 minutes'));

  insert into public.property_reservations(reference,member_id,property_id,kind,starts_at,ends_at,rooms,service,guest_names,note,response_due_at)
  values (v_ref, auth.uid(), p_property_id, p_kind, p_starts_at, case when p_kind='stay' then p_ends_at end,
    case when p_kind='stay' then p_rooms end, case when p_kind='visit' then nullif(trim(coalesce(p_service,'')),'') end,
    v_guests, nullif(trim(coalesce(p_note,'')),''), v_due)
  returning id into v_id;

  perform public.issue_property_reservation_link(v_id);
  perform public.queue_email('reservation_requested', (select email from auth.users where id=auth.uid()),
    public.property_reservation_payload(v_id), 'reservation_requested:'||v_id, 2::smallint);
  return v_ref;
end; $$;

create or replace function public.list_my_property_reservations()
returns table(id uuid, reference text, status text, kind text, property_name text, partner_name text, address text,
  starts_at timestamptz, ends_at timestamptz, rooms integer, service text, guest_names text[], note text,
  proposed_starts_at timestamptz, proposed_ends_at timestamptz, property_note text, decline_reason text,
  cancelled_by text, cancellation_reason text, created_at timestamptz, can_cancel boolean)
language sql stable security definer set search_path=public,pg_temp as $$
  select r.id, r.reference, r.status, r.kind, pp.name::text, pa.name::text, pp.address::text, r.starts_at, r.ends_at, r.rooms, r.service,
    r.guest_names, r.note, r.proposed_starts_at, r.proposed_ends_at, r.property_note, r.decline_reason, r.cancelled_by, r.cancellation_reason,
    r.created_at, (r.status in ('requested','alternative_proposed','confirmed') and r.starts_at > now())
  from public.property_reservations r join public.partner_properties pp on pp.id=r.property_id join public.partners pa on pa.id=pp.partner_id
  where r.member_id=auth.uid()
  order by r.starts_at desc;
$$;

create or replace function public.cancel_my_property_reservation(p_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_r public.property_reservations; v_email text;
begin
  select * into v_r from public.property_reservations where id=p_id and member_id=auth.uid() for update;
  if not found or v_r.status not in ('requested','alternative_proposed','confirmed') or v_r.starts_at <= now() then
    raise exception 'This reservation can no longer be cancelled';
  end if;
  update public.property_reservations set status='cancelled', cancelled_at=now(), cancelled_by='member',
    cancellation_reason=nullif(trim(coalesce(p_reason,'')),''), property_token_hash=null, updated_at=now() where id=p_id;
  select reservation_email into v_email from public.partner_properties where id=v_r.property_id;
  perform public.queue_email('property_reservation_cancelled', v_email, public.property_reservation_payload(p_id)||jsonb_build_object('cancelled_by','member'),
    'property_reservation_cancelled:'||p_id, 1::smallint);
end; $$;

create or replace function public.answer_property_reservation_alternative(p_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_r public.property_reservations; v_email text;
begin
  select * into v_r from public.property_reservations where id=p_id and member_id=auth.uid() for update;
  if not found or v_r.status<>'alternative_proposed' then raise exception 'There is no alternative waiting for your answer'; end if;
  select reservation_email into v_email from public.partner_properties where id=v_r.property_id;
  if p_accept then
    if v_r.proposed_starts_at <= now() then raise exception 'The suggested time has already passed'; end if;
    update public.property_reservations set status='confirmed', starts_at=proposed_starts_at,
      ends_at=case when kind='stay' then proposed_ends_at else ends_at end, updated_at=now() where id=p_id;
    perform public.queue_email('reservation_confirmed', (select email from auth.users where id=auth.uid()),
      public.property_reservation_payload(p_id), 'reservation_confirmed:'||p_id, 1::smallint);
    perform public.queue_email('property_reservation_alternative_accepted', v_email, public.property_reservation_payload(p_id),
      'property_reservation_alternative_accepted:'||p_id, 1::smallint);
  else
    update public.property_reservations set status='cancelled', cancelled_at=now(), cancelled_by='member',
      cancellation_reason='Suggested alternative declined', property_token_hash=null, updated_at=now() where id=p_id;
    perform public.queue_email('property_reservation_cancelled', v_email, public.property_reservation_payload(p_id)||jsonb_build_object('cancelled_by','member','alternative_declined',true),
      'property_reservation_cancelled:'||p_id, 1::smallint);
  end if;
end; $$;

-- 4. Property / concierge responses ------------------------------------------
create or replace function public.apply_property_reservation_response(p_id uuid, p_action text, p_note text, p_reason text,
  p_proposed_starts_at timestamptz, p_proposed_ends_at timestamptz, p_via text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_r public.property_reservations; v_member_email text;
begin
  select * into v_r from public.property_reservations where id=p_id for update;
  if not found then raise exception 'Reservation not found'; end if;
  if v_r.status<>'requested' then raise exception 'This reservation has already been answered (%)', replace(v_r.status,'_',' '); end if;
  if char_length(coalesce(p_note,''))>500 then raise exception 'The note must be 500 characters or fewer'; end if;
  select email into v_member_email from auth.users where id=v_r.member_id;
  if p_action='confirm' then
    update public.property_reservations set status='confirmed', property_note=nullif(trim(coalesce(p_note,'')),''),
      responded_at=now(), responded_via=p_via, updated_at=now() where id=p_id;
    perform public.queue_email('reservation_confirmed', v_member_email, public.property_reservation_payload(p_id), 'reservation_confirmed:'||p_id, 1::smallint);
  elsif p_action='propose' then
    if p_proposed_starts_at is null or p_proposed_starts_at <= now() then raise exception 'Suggest a time in the future'; end if;
    if v_r.kind='stay' and (p_proposed_ends_at is null or p_proposed_ends_at <= p_proposed_starts_at) then raise exception 'Suggested check-out must be after check-in'; end if;
    update public.property_reservations set status='alternative_proposed', proposed_starts_at=p_proposed_starts_at,
      proposed_ends_at=case when kind='stay' then p_proposed_ends_at end, property_note=nullif(trim(coalesce(p_note,'')),''),
      responded_at=now(), responded_via=p_via, updated_at=now() where id=p_id;
    perform public.queue_email('reservation_alternative', v_member_email, public.property_reservation_payload(p_id), 'reservation_alternative:'||p_id, 1::smallint);
  elsif p_action='decline' then
    if char_length(trim(coalesce(p_reason,''))) not between 3 and 300 then raise exception 'Give a short reason for declining'; end if;
    update public.property_reservations set status='declined', decline_reason=trim(p_reason), property_note=nullif(trim(coalesce(p_note,'')),''),
      responded_at=now(), responded_via=p_via, property_token_hash=null, updated_at=now() where id=p_id;
    perform public.queue_email('reservation_declined', v_member_email, public.property_reservation_payload(p_id), 'reservation_declined:'||p_id, 1::smallint);
  else
    raise exception 'Unknown response';
  end if;
end; $$;

-- Anonymous: the property opens its private link.
create or replace function public.get_property_reservation_by_token(p_token text)
returns jsonb language plpgsql stable security definer set search_path=public,extensions,pg_temp as $$
declare v_id uuid; v_status text;
begin
  select id, status into v_id, v_status from public.property_reservations
  where property_token_hash=encode(digest(coalesce(p_token,''),'sha256'),'hex') and property_token_expires_at>now();
  if v_id is null then return null; end if;
  return public.property_reservation_payload(v_id) || jsonb_build_object('status', v_status, 'can_respond', v_status='requested',
    'member_active', exists(select 1 from public.property_reservations r join public.profiles p on p.id=r.member_id where r.id=v_id and p.membership_state::text='active'));
end; $$;

create or replace function public.respond_property_reservation_by_token(p_token text, p_action text, p_note text default null, p_reason text default null,
  p_proposed_starts_at timestamptz default null, p_proposed_ends_at timestamptz default null)
returns text language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v_id uuid;
begin
  select id into v_id from public.property_reservations
  where property_token_hash=encode(digest(coalesce(p_token,''),'sha256'),'hex') and property_token_expires_at>now() for update;
  if v_id is null then raise exception 'This link is invalid or has expired. Please contact the One Club concierge.'; end if;
  perform public.apply_property_reservation_response(v_id, p_action, p_note, p_reason, p_proposed_starts_at, p_proposed_ends_at, 'link');
  insert into public.audit_log(actor_id,action,entity_type,entity_id,details)
  values(null,'property_reservation.'||p_action,'property_reservation',v_id::text,jsonb_build_object('via','link'));
  return (select status from public.property_reservations where id=v_id);
end; $$;

-- 5. Concierge (general staff / admin) -----------------------------------------
create or replace function public.list_property_reservations_for_concierge()
returns table(id uuid, reference text, status text, kind text, property_name text, partner_name text,
  property_email text, property_phone text, member_name text, member_number text, member_email text, member_phone text,
  starts_at timestamptz, ends_at timestamptz, rooms integer, service text, guest_names text[], note text,
  proposed_starts_at timestamptz, proposed_ends_at timestamptz, property_note text, decline_reason text,
  response_due_at timestamptz, escalated_at timestamptz, responded_via text, cancelled_by text, cancellation_reason text,
  created_at timestamptz, overdue boolean)
language plpgsql stable security definer set search_path=public,pg_temp as $$
#variable_conflict use_column
begin
  if not public.can_manage_partner_content() then raise exception 'Concierge permission required'; end if;
  return query select r.id, r.reference, r.status, r.kind, pp.name::text, pa.name::text, pp.reservation_email::text, pp.reservation_phone::text,
    pr.full_name::text, pr.member_number::text, u.email::text, pr.phone::text, r.starts_at, r.ends_at, r.rooms, r.service, r.guest_names, r.note,
    r.proposed_starts_at, r.proposed_ends_at, r.property_note, r.decline_reason, r.response_due_at, r.escalated_at, r.responded_via,
    r.cancelled_by, r.cancellation_reason, r.created_at, (r.status='requested' and r.response_due_at<=now())
  from public.property_reservations r join public.partner_properties pp on pp.id=r.property_id join public.partners pa on pa.id=pp.partner_id
  join public.profiles pr on pr.id=r.member_id left join auth.users u on u.id=r.member_id
  order by r.created_at asc;
end; $$;

create or replace function public.concierge_respond_property_reservation(p_id uuid, p_action text, p_note text default null, p_reason text default null,
  p_proposed_starts_at timestamptz default null, p_proposed_ends_at timestamptz default null)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not public.can_manage_partner_content() then raise exception 'Concierge permission required'; end if;
  perform public.apply_property_reservation_response(p_id, p_action, p_note, p_reason, p_proposed_starts_at, p_proposed_ends_at, 'concierge');
  insert into public.audit_log(actor_id,action,entity_type,entity_id,details)
  values(auth.uid(),'property_reservation.'||p_action,'property_reservation',p_id::text,jsonb_build_object('via','concierge'));
end; $$;

create or replace function public.concierge_resend_property_link(p_id uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not public.can_manage_partner_content() then raise exception 'Concierge permission required'; end if;
  if not exists(select 1 from public.property_reservations where id=p_id and status in ('requested','confirmed') and coalesce(ends_at,starts_at)>now()) then
    raise exception 'A link can only be resent for an open, upcoming reservation';
  end if;
  if not exists(select 1 from public.property_reservations r join public.partner_properties pp on pp.id=r.property_id where r.id=p_id and pp.reservation_email is not null) then
    raise exception 'This property has no reservation email. Call them instead.';
  end if;
  perform public.issue_property_reservation_link(p_id);
  insert into public.audit_log(actor_id,action,entity_type,entity_id,details) values(auth.uid(),'property_reservation.link_resent','property_reservation',p_id::text,'{}'::jsonb);
end; $$;

create or replace function public.concierge_cancel_property_reservation(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_r public.property_reservations;
begin
  if not public.can_manage_partner_content() then raise exception 'Concierge permission required'; end if;
  if char_length(trim(coalesce(p_reason,''))) not between 3 and 300 then raise exception 'Enter a reason for cancelling'; end if;
  select * into v_r from public.property_reservations where id=p_id for update;
  if not found or v_r.status not in ('requested','alternative_proposed','confirmed') then raise exception 'This reservation is not open'; end if;
  update public.property_reservations set status='cancelled', cancelled_at=now(), cancelled_by='club', cancellation_reason=trim(p_reason),
    property_token_hash=null, updated_at=now() where id=p_id;
  perform public.queue_email('reservation_cancelled_by_club', (select email from auth.users where id=v_r.member_id),
    public.property_reservation_payload(p_id), 'reservation_cancelled_by_club:'||p_id, 1::smallint);
  perform public.queue_email('property_reservation_cancelled', (select reservation_email from public.partner_properties where id=v_r.property_id),
    public.property_reservation_payload(p_id)||jsonb_build_object('cancelled_by','club'), 'property_reservation_cancelled:'||p_id, 1::smallint);
  insert into public.audit_log(actor_id,action,entity_type,entity_id,details) values(auth.uid(),'property_reservation.cancelled','property_reservation',p_id::text,jsonb_build_object('reason',trim(p_reason)));
end; $$;

-- 6. Lifecycle (every 15 minutes) ------------------------------------------------
create or replace function public.process_property_reservations()
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_row record; v_escalated integer:=0; v_expired integer:=0; v_completed integer:=0;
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
  update public.property_reservations set status='completed', updated_at=now()
  where status='confirmed' and coalesce(ends_at,starts_at) + interval '1 day' <= now();
  get diagnostics v_completed = row_count;
  return jsonb_build_object('escalated',v_escalated,'expired',v_expired,'completed',v_completed);
end; $$;

select cron.unschedule(jobid) from cron.job where jobname='oneclub-property-reservations';
select cron.schedule('oneclub-property-reservations','*/15 * * * *','select public.process_property_reservations();');

-- Account deletion: open reservations are cancelled (property told) before anonymisation.
create or replace function public.cancel_property_reservations_on_deletion()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_row record;
begin
  begin
  for v_row in select r.id, pp.reservation_email from public.property_reservations r join public.partner_properties pp on pp.id=r.property_id
    where r.member_id=new.id and r.status in ('requested','alternative_proposed','confirmed') loop
    update public.property_reservations set status='cancelled', cancelled_at=now(), cancelled_by='member', cancellation_reason='Member account closed',
      property_token_hash=null, updated_at=now() where id=v_row.id;
    perform public.queue_email('property_reservation_cancelled', v_row.reservation_email,
      public.property_reservation_payload(v_row.id)||jsonb_build_object('cancelled_by','member'), 'property_reservation_cancelled:'||v_row.id, 1::smallint);
  end loop;
  exception when others then raise warning 'Reservations could not be cancelled on account deletion: %', sqlerrm;
  end;
  return null;
end; $$;
drop trigger if exists cancel_property_reservations_on_deletion_trigger on public.profiles;
create trigger cancel_property_reservations_on_deletion_trigger after update of deleted_at on public.profiles
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function public.cancel_property_reservations_on_deletion();

-- Grants ---------------------------------------------------------------------
revoke all on function public.set_property_reservation_settings(uuid,text[],integer), public.list_partner_properties_for_management(),
  public.get_reservable_properties(), public.request_property_reservation(uuid,text,timestamptz,timestamptz,integer,text,text[],text),
  public.list_my_property_reservations(), public.cancel_my_property_reservation(uuid,text), public.answer_property_reservation_alternative(uuid,boolean),
  public.list_property_reservations_for_concierge(), public.concierge_respond_property_reservation(uuid,text,text,text,timestamptz,timestamptz),
  public.concierge_resend_property_link(uuid), public.concierge_cancel_property_reservation(uuid,text) from public, anon;
grant execute on function public.set_property_reservation_settings(uuid,text[],integer), public.list_partner_properties_for_management(),
  public.get_reservable_properties(), public.request_property_reservation(uuid,text,timestamptz,timestamptz,integer,text,text[],text),
  public.list_my_property_reservations(), public.cancel_my_property_reservation(uuid,text), public.answer_property_reservation_alternative(uuid,boolean),
  public.list_property_reservations_for_concierge(), public.concierge_respond_property_reservation(uuid,text,text,text,timestamptz,timestamptz),
  public.concierge_resend_property_link(uuid), public.concierge_cancel_property_reservation(uuid,text) to authenticated;
revoke all on function public.get_property_reservation_by_token(text), public.respond_property_reservation_by_token(text,text,text,text,timestamptz,timestamptz) from public;
grant execute on function public.get_property_reservation_by_token(text), public.respond_property_reservation_by_token(text,text,text,text,timestamptz,timestamptz) to anon, authenticated;
revoke all on function public.property_reservation_payload(uuid), public.issue_property_reservation_link(uuid),
  public.apply_property_reservation_response(uuid,text,text,text,timestamptz,timestamptz,text), public.process_property_reservations(),
  public.cancel_property_reservations_on_deletion() from public, anon, authenticated;

commit;
