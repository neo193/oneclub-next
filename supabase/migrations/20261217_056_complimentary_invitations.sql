begin;

-- Complimentary membership invitations (owner request 2026-12-17: Suvi Resort members get a free year of One Club).
-- An administrator pastes a list of names and emails; each address gets a personal invitation email. Accepting the
-- invitation activates the chosen tier straight away with no payment (source 'complimentary'); the term then renews
-- normally. Standard (enquiry) invitations are unchanged.

alter table public.membership_invitations
  add column if not exists offer_kind text not null default 'standard',
  add column if not exists offer_tier_id uuid references public.membership_tiers(id) on delete restrict,
  add column if not exists offer_source text,
  add column if not exists offer_note text,
  add column if not exists invited_name text;

alter table public.membership_invitations drop constraint if exists membership_invitations_offer_kind_check;
alter table public.membership_invitations add constraint membership_invitations_offer_kind_check check (
  (offer_kind = 'standard' and offer_tier_id is null)
  or (offer_kind = 'complimentary' and offer_tier_id is not null)
);

create index if not exists membership_invitations_offer_kind_idx on public.membership_invitations (offer_kind, created_at desc);

-- Account deletion tombstones the invitation email (finalize_member_account_anonymization); remove the name with it.
create or replace function public.scrub_tombstoned_invitation()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if new.email like 'removed+%@deleted.invalid' then
    new.invited_name := null;
    new.offer_note := null;
  end if;
  return new;
end $$;
drop trigger if exists scrub_tombstoned_invitation_trigger on public.membership_invitations;
create trigger scrub_tombstoned_invitation_trigger before update of email on public.membership_invitations
  for each row execute function public.scrub_tombstoned_invitation();

-- Normalises a pasted list: [{name, email}] -> one row per entry with a status the admin can review before sending.
-- new | existing_account | open_invitation | invalid | duplicate
create or replace function public.preview_complimentary_invitations(p_rows jsonb)
returns table(row_no integer, full_name text, email text, status text)
language plpgsql security definer set search_path=public,auth,pg_temp as $$
begin
  if not public.is_membership_tier_admin() then raise exception 'Administrator permission required'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'The list could not be read'; end if;
  if jsonb_array_length(p_rows) > 500 then raise exception 'Send at most 500 invitations at a time'; end if;
  return query
  with input as (
    select (ordinality)::integer as n,
      trim(coalesce(value->>'name', '')) as name,
      lower(trim(coalesce(value->>'email', ''))) as mail
    from jsonb_array_elements(p_rows) with ordinality
  )
  select i.n, i.name, i.mail,
    case
      when char_length(i.name) < 2 or char_length(i.name) > 120 or i.mail !~* '^[A-Z0-9._%+''-]+@[A-Z0-9.-]+\.[A-Z]{2,}$' then 'invalid'
      when exists(select 1 from input d where d.mail = i.mail and d.n < i.n) then 'duplicate'
      when exists(select 1 from auth.users u join public.profiles p on p.id = u.id
                  where lower(u.email) = i.mail and p.deleted_at is null) then 'existing_account'
      when exists(select 1 from public.membership_invitations m
                  where lower(m.email) = i.mail and m.status = 'active' and m.expires_at > now()) then 'open_invitation'
      else 'new'
    end
  from input i order by i.n;
end $$;

-- Creates and emails a complimentary invitation for every 'new' row. Rows with any other status are skipped.
create or replace function public.create_complimentary_invitations(
  p_rows jsonb, p_tier_id uuid, p_offer_source text, p_note text, p_valid_days integer default 60
) returns table(full_name text, email text, status text)
language plpgsql security definer set search_path=public,extensions,auth,pg_temp as $$
declare
  v_tier public.membership_tiers;
  v_row record;
  v_token text;
  v_id uuid;
  v_expires timestamptz;
begin
  if not public.is_membership_tier_admin() then raise exception 'Administrator permission required'; end if;
  select * into v_tier from public.membership_tiers where id = p_tier_id;
  if not found or v_tier.status in ('retired','archived') then raise exception 'Choose an available membership tier'; end if;
  if v_tier.allocation_limit is not null then raise exception 'Complimentary invitations are only available for tiers without a place limit'; end if;
  if char_length(trim(coalesce(p_offer_source, ''))) not between 2 and 80 then raise exception 'Say where these guests are members (2 to 80 characters)'; end if;
  if char_length(trim(coalesce(p_note, ''))) not between 3 and 300 then raise exception 'Add an internal note (3 to 300 characters)'; end if;
  if p_valid_days is null or p_valid_days not between 7 and 120 then raise exception 'Validity must be between 7 and 120 days'; end if;
  v_expires := now() + make_interval(days => p_valid_days);

  for v_row in select * from public.preview_complimentary_invitations(p_rows) loop
    if v_row.status <> 'new' then
      full_name := v_row.full_name; email := v_row.email; status := v_row.status; return next;
      continue;
    end if;
    v_token := encode(gen_random_bytes(32), 'hex');
    insert into public.membership_invitations(email, token_hash, expires_at, created_by, offer_kind, offer_tier_id, offer_source, offer_note, invited_name)
    values (v_row.email, encode(digest(v_token, 'sha256'), 'hex'), v_expires, auth.uid(), 'complimentary', v_tier.id,
      trim(p_offer_source), trim(p_note), v_row.full_name)
    returning id into v_id;
    insert into public.audit_log(actor_id, action, entity_type, entity_id, details)
    values (auth.uid(), 'invitation.complimentary_created', 'membership_invitation', v_id::text,
      jsonb_build_object('email', v_row.email, 'tier', v_tier.code, 'offer_source', trim(p_offer_source), 'expires_in_days', p_valid_days));
    perform public.queue_email('membership_invitation_complimentary', v_row.email,
      jsonb_build_object('full_name', v_row.full_name, 'email', v_row.email, 'token', v_token, 'expires_at', v_expires,
        'tier_name', v_tier.name, 'validity_months', v_tier.validity_months, 'offer_source', trim(p_offer_source),
        '_wipe_after_send', jsonb_build_array('token')),
      'membership_invitation_complimentary:' || v_id, 2::smallint);
    full_name := v_row.full_name; email := v_row.email; status := 'sent'; return next;
  end loop;
end $$;

-- Tracking list for the admin panel: each person's latest complimentary invitation (a resend replaces the old row).
create or replace function public.list_complimentary_invitations()
returns table(id uuid, full_name text, email text, tier_name text, offer_source text, offer_note text, status text,
  created_at timestamptz, expires_at timestamptz, used_at timestamptz)
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not public.is_membership_tier_admin() then raise exception 'Administrator permission required'; end if;
  return query
  select latest.* from (
    select distinct on (lower(m.email)) m.id, m.invited_name, m.email, t.name, m.offer_source, m.offer_note,
      case when m.status = 'active' and m.expires_at <= now() then 'expired' else m.status end,
      m.created_at, m.expires_at, m.used_at
    from public.membership_invitations m join public.membership_tiers t on t.id = m.offer_tier_id
    where m.offer_kind = 'complimentary' and m.email not like 'removed+%@deleted.invalid'
    order by lower(m.email), m.created_at desc
  ) latest
  order by latest.created_at desc, latest.invited_name;
end $$;

-- Replaces an unused (active or expired) complimentary invitation with a fresh link and a new validity period.
create or replace function public.resend_complimentary_invitation(p_invitation_id uuid, p_valid_days integer default 60)
returns void language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare v_old public.membership_invitations; v_tier public.membership_tiers; v_token text := encode(gen_random_bytes(32), 'hex'); v_id uuid; v_expires timestamptz;
begin
  if not public.is_membership_tier_admin() then raise exception 'Administrator permission required'; end if;
  if p_valid_days is null or p_valid_days not between 7 and 120 then raise exception 'Validity must be between 7 and 120 days'; end if;
  select * into v_old from public.membership_invitations where id = p_invitation_id and offer_kind = 'complimentary' for update;
  if not found then raise exception 'Invitation not found'; end if;
  if v_old.status not in ('active', 'expired') then raise exception 'Only an unused invitation can be sent again'; end if;
  if exists(select 1 from auth.users u join public.profiles p on p.id = u.id where lower(u.email) = lower(v_old.email) and p.deleted_at is null
            and p.membership_state::text in ('active','suspended')) then raise exception 'This person already has a membership'; end if;
  select * into v_tier from public.membership_tiers where id = v_old.offer_tier_id;
  if v_tier.status in ('retired','archived') then raise exception 'This invitation''s tier is no longer available'; end if;
  v_expires := now() + make_interval(days => p_valid_days);
  update public.membership_invitations set status = 'revoked' where id = v_old.id;
  insert into public.membership_invitations(email, token_hash, expires_at, created_by, offer_kind, offer_tier_id, offer_source, offer_note, invited_name)
  values (v_old.email, encode(digest(v_token, 'sha256'), 'hex'), v_expires, auth.uid(), 'complimentary', v_old.offer_tier_id,
    v_old.offer_source, v_old.offer_note, v_old.invited_name)
  returning id into v_id;
  insert into public.audit_log(actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'invitation.complimentary_resent', 'membership_invitation', v_id::text, jsonb_build_object('replaces', v_old.id, 'email', v_old.email));
  perform public.queue_email('membership_invitation_complimentary', v_old.email,
    jsonb_build_object('full_name', v_old.invited_name, 'email', v_old.email, 'token', v_token, 'expires_at', v_expires,
      'tier_name', v_tier.name, 'validity_months', v_tier.validity_months, 'offer_source', v_old.offer_source, 'reissued', true,
      '_wipe_after_send', jsonb_build_array('token')),
    'membership_invitation_complimentary:' || v_id, 2::smallint);
end $$;

create or replace function public.revoke_complimentary_invitation(p_invitation_id uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not public.is_membership_tier_admin() then raise exception 'Administrator permission required'; end if;
  update public.membership_invitations set status = 'revoked'
    where id = p_invitation_id and offer_kind = 'complimentary' and status = 'active';
  if not found then raise exception 'Only an unused invitation can be withdrawn'; end if;
  insert into public.audit_log(actor_id, action, entity_type, entity_id) values (auth.uid(), 'invitation.complimentary_revoked', 'membership_invitation', p_invitation_id::text);
end $$;

-- What an invitation offers, for the invitation page (anon). Nothing is returned for an unusable token.
create or replace function public.get_invitation_offer(p_token text)
returns table(offer_kind text, tier_name text, validity_months integer, offer_source text)
language plpgsql stable security definer set search_path=public,extensions,pg_temp as $$
begin
  return query
  select m.offer_kind, t.name, t.validity_months, m.offer_source
  from public.membership_invitations m left join public.membership_tiers t on t.id = m.offer_tier_id
  where m.token_hash = encode(digest(p_token, 'sha256'), 'hex') and m.status = 'active' and m.expires_at > now()
  limit 1;
end $$;

-- Accepting: standard invitations work as before (payment_pending). Complimentary invitations activate the offered
-- tier immediately; the activation triggers assign the member number, dates and the term, and send the welcome email.
create or replace function public.accept_membership_invitation(p_token text)
returns boolean language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_inv public.membership_invitations%rowtype; v_email text := lower(coalesce(auth.jwt()->>'email','')); v_state text; v_tier public.membership_tiers;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into v_inv from public.membership_invitations
    where token_hash=encode(digest(p_token,'sha256'),'hex') for update;
  if v_inv.id is null then raise exception 'Invitation not found'; end if;
  if v_inv.status<>'active' or v_inv.expires_at<=now() then raise exception 'Invitation is no longer active'; end if;
  if lower(v_inv.email)<>v_email then raise exception 'Invitation belongs to a different email address'; end if;

  if v_inv.offer_kind = 'complimentary' then
    select membership_state::text into v_state from public.profiles where id=auth.uid() and app_role::text='member' for update;
    if v_state is null then raise exception 'This invitation is for a member account'; end if;
    if v_state in ('active','suspended') then raise exception 'Your account already has a One Club membership'; end if;
    select * into v_tier from public.membership_tiers where id=v_inv.offer_tier_id;
    if not found or v_tier.status in ('retired','archived') then raise exception 'This membership offer is no longer available. Please contact One Club.'; end if;
    update public.membership_invitations set status='used',used_at=now(),used_by=auth.uid() where id=v_inv.id;
    update public.profiles set pending_membership_tier_id=v_tier.id, pending_membership_plan=v_tier.code,
      pending_membership_source='complimentary', membership_state='active', updated_at=now()
      where id=auth.uid();
    update public.membership_terms set amount_paise=0, reason=coalesce(v_inv.offer_note, 'Complimentary invitation')
      where member_id=auth.uid() and status='active';
    insert into public.audit_log(actor_id,action,entity_type,entity_id,details)
      values(auth.uid(),'invitation.complimentary_accepted','membership_invitation',v_inv.id::text,
        jsonb_build_object('email',v_email,'tier',v_tier.code,'previous_state',v_state));
    return true;
  end if;

  update public.membership_invitations set status='used',used_at=now(),used_by=auth.uid() where id=v_inv.id;
  update public.profiles set membership_state='payment_pending',updated_at=now() where id=auth.uid() and membership_state='none';
  insert into public.audit_log(actor_id,action,entity_type,entity_id,details)
    values(auth.uid(),'invitation.accepted','membership_invitation',v_inv.id::text,jsonb_build_object('email',v_email));
  return true;
end;
$$;

revoke all on function public.scrub_tombstoned_invitation() from public, anon, authenticated;
revoke all on function public.preview_complimentary_invitations(jsonb), public.create_complimentary_invitations(jsonb,uuid,text,text,integer),
  public.list_complimentary_invitations(), public.resend_complimentary_invitation(uuid,integer),
  public.revoke_complimentary_invitation(uuid), public.get_invitation_offer(text), public.accept_membership_invitation(text) from public, anon;
grant execute on function public.preview_complimentary_invitations(jsonb), public.create_complimentary_invitations(jsonb,uuid,text,text,integer),
  public.list_complimentary_invitations(), public.resend_complimentary_invitation(uuid,integer),
  public.revoke_complimentary_invitation(uuid), public.accept_membership_invitation(text) to authenticated;
grant execute on function public.get_invitation_offer(text) to anon, authenticated;

commit;
