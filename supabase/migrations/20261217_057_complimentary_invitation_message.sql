begin;

-- Complimentary invitations: the email's opening paragraph is written by the administrator for each batch
-- (resort members, goodwill, corporate partners…) instead of the fixed "As a member of <source>" sentence.
-- Replaces the offer_source input of migration 056. Invitations created under 056 keep offer_source; the email
-- template rebuilds their original sentence when they are resent.

alter table public.membership_invitations add column if not exists offer_message text;

-- Account deletion (tombstoned email) also clears the message, which may name the person's employer or club.
create or replace function public.scrub_tombstoned_invitation()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if new.email like 'removed+%@deleted.invalid' then
    new.invited_name := null;
    new.offer_note := null;
    new.offer_message := null;
  end if;
  return new;
end $$;

drop function if exists public.create_complimentary_invitations(jsonb, uuid, text, text, integer);
create function public.create_complimentary_invitations(
  p_rows jsonb, p_tier_id uuid, p_message text, p_note text, p_valid_days integer default 60
) returns table(full_name text, email text, status text)
language plpgsql security definer set search_path=public,extensions,auth,pg_temp as $$
declare
  v_tier public.membership_tiers;
  v_row record;
  v_token text;
  v_id uuid;
  v_expires timestamptz;
  v_message text := regexp_replace(trim(coalesce(p_message, '')), '\s+', ' ', 'g');
begin
  if not public.is_membership_tier_admin() then raise exception 'Administrator permission required'; end if;
  select * into v_tier from public.membership_tiers where id = p_tier_id;
  if not found or v_tier.status in ('retired','archived') then raise exception 'Choose an available membership tier'; end if;
  if v_tier.allocation_limit is not null then raise exception 'Complimentary invitations are only available for tiers without a place limit'; end if;
  if char_length(v_message) not between 20 and 600 then raise exception 'Write the opening of the email (20 to 600 characters)'; end if;
  if char_length(trim(coalesce(p_note, ''))) not between 3 and 300 then raise exception 'Add an internal note (3 to 300 characters)'; end if;
  if p_valid_days is null or p_valid_days not between 7 and 120 then raise exception 'Validity must be between 7 and 120 days'; end if;
  v_expires := now() + make_interval(days => p_valid_days);

  for v_row in select * from public.preview_complimentary_invitations(p_rows) loop
    if v_row.status <> 'new' then
      full_name := v_row.full_name; email := v_row.email; status := v_row.status; return next;
      continue;
    end if;
    v_token := encode(gen_random_bytes(32), 'hex');
    insert into public.membership_invitations(email, token_hash, expires_at, created_by, offer_kind, offer_tier_id, offer_message, offer_note, invited_name)
    values (v_row.email, encode(digest(v_token, 'sha256'), 'hex'), v_expires, auth.uid(), 'complimentary', v_tier.id,
      v_message, trim(p_note), v_row.full_name)
    returning id into v_id;
    insert into public.audit_log(actor_id, action, entity_type, entity_id, details)
    values (auth.uid(), 'invitation.complimentary_created', 'membership_invitation', v_id::text,
      jsonb_build_object('email', v_row.email, 'tier', v_tier.code, 'expires_in_days', p_valid_days));
    perform public.queue_email('membership_invitation_complimentary', v_row.email,
      jsonb_build_object('full_name', v_row.full_name, 'email', v_row.email, 'token', v_token, 'expires_at', v_expires,
        'tier_name', v_tier.name, 'validity_months', v_tier.validity_months, 'intro', v_message,
        '_wipe_after_send', jsonb_build_array('token')),
      'membership_invitation_complimentary:' || v_id, 2::smallint);
    full_name := v_row.full_name; email := v_row.email; status := 'sent'; return next;
  end loop;
end $$;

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
  insert into public.membership_invitations(email, token_hash, expires_at, created_by, offer_kind, offer_tier_id, offer_source, offer_message, offer_note, invited_name)
  values (v_old.email, encode(digest(v_token, 'sha256'), 'hex'), v_expires, auth.uid(), 'complimentary', v_old.offer_tier_id,
    v_old.offer_source, v_old.offer_message, v_old.offer_note, v_old.invited_name)
  returning id into v_id;
  insert into public.audit_log(actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'invitation.complimentary_resent', 'membership_invitation', v_id::text, jsonb_build_object('replaces', v_old.id, 'email', v_old.email));
  perform public.queue_email('membership_invitation_complimentary', v_old.email,
    jsonb_build_object('full_name', v_old.invited_name, 'email', v_old.email, 'token', v_token, 'expires_at', v_expires,
      'tier_name', v_tier.name, 'validity_months', v_tier.validity_months, 'intro', v_old.offer_message,
      'offer_source', v_old.offer_source, 'reissued', true, '_wipe_after_send', jsonb_build_array('token')),
    'membership_invitation_complimentary:' || v_id, 2::smallint);
end $$;

-- The tracking list now also returns the message each person was sent.
drop function if exists public.list_complimentary_invitations();
create function public.list_complimentary_invitations()
returns table(id uuid, full_name text, email text, tier_name text, offer_message text, offer_source text, offer_note text, status text,
  created_at timestamptz, expires_at timestamptz, used_at timestamptz)
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not public.is_membership_tier_admin() then raise exception 'Administrator permission required'; end if;
  return query
  select latest.* from (
    select distinct on (lower(m.email)) m.id, m.invited_name, m.email, t.name, m.offer_message, m.offer_source, m.offer_note,
      case when m.status = 'active' and m.expires_at <= now() then 'expired' else m.status end,
      m.created_at, m.expires_at, m.used_at
    from public.membership_invitations m join public.membership_tiers t on t.id = m.offer_tier_id
    where m.offer_kind = 'complimentary' and m.email not like 'removed+%@deleted.invalid'
    order by lower(m.email), m.created_at desc
  ) latest
  order by latest.created_at desc, latest.invited_name;
end $$;

revoke all on function public.create_complimentary_invitations(jsonb,uuid,text,text,integer),
  public.list_complimentary_invitations(), public.resend_complimentary_invitation(uuid,integer) from public, anon;
grant execute on function public.create_complimentary_invitations(jsonb,uuid,text,text,integer),
  public.list_complimentary_invitations(), public.resend_complimentary_invitation(uuid,integer) to authenticated;

commit;
