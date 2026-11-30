begin;

-- Phase 2 transactional email: invitation, membership activation (welcome /
-- receipt) and payment-window reminders. See migration 047 for the outbox.

-- 1. Invitations are emailed automatically on approval and on reissue. The raw
--    token travels only in the outbox payload and is wiped once sent.
create or replace function public.approve_enquiry_and_create_invitation(p_enquiry_id uuid)
returns text language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_email text; v_name text; v_token text := encode(gen_random_bytes(32),'hex'); v_invitation_id uuid; v_expires timestamptz := now()+interval '30 days';
begin
  if not public.is_staff_or_admin() then raise exception 'Not authorised'; end if;
  select lower(email), full_name into v_email, v_name from public.enquiries where id=p_enquiry_id for update;
  if v_email is null then raise exception 'Enquiry not found'; end if;
  update public.membership_invitations set status='revoked'
    where lower(email)=v_email and status='active';
  insert into public.membership_invitations(enquiry_id,email,token_hash,expires_at,created_by)
    values(p_enquiry_id,v_email,encode(digest(v_token,'sha256'),'hex'),v_expires,auth.uid())
    returning id into v_invitation_id;
  update public.enquiries set status='approved',reviewed_at=now(),reviewed_by=auth.uid(),updated_at=now()
    where id=p_enquiry_id;
  insert into public.audit_log(actor_id,action,entity_type,entity_id,details)
    values(auth.uid(),'invitation.created','membership_invitation',v_invitation_id::text,jsonb_build_object('email',v_email,'expires_in_days',30));
  perform public.queue_email('membership_invitation', v_email,
    jsonb_build_object('full_name',v_name,'email',v_email,'token',v_token,'expires_at',v_expires,'_wipe_after_send',jsonb_build_array('token')),
    'membership_invitation:'||v_invitation_id, 1::smallint);
  return v_token;
end;
$$;

create or replace function public.reissue_enquiry_invitation(p_enquiry_id uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_enquiry public.enquiries%rowtype;
  v_token text := encode(gen_random_bytes(32), 'hex');
  v_invitation_id uuid;
  v_expires timestamptz := now() + interval '30 days';
begin
  if not public.is_staff_or_admin() then
    raise exception 'Not authorised';
  end if;

  select * into v_enquiry from public.enquiries where id = p_enquiry_id for update;
  if v_enquiry.id is null then raise exception 'Enquiry not found'; end if;
  if v_enquiry.status <> 'approved' then raise exception 'Only approved enquiries can receive an approval link'; end if;
  if exists (select 1 from public.membership_invitations where enquiry_id = p_enquiry_id and status = 'used') then
    raise exception 'This invitation has already been accepted';
  end if;

  update public.membership_invitations set status = 'revoked' where enquiry_id = p_enquiry_id and status = 'active';

  insert into public.membership_invitations(enquiry_id, email, token_hash, expires_at, created_by)
  values (p_enquiry_id, lower(v_enquiry.email), encode(digest(v_token, 'sha256'), 'hex'), v_expires, auth.uid())
  returning id into v_invitation_id;

  insert into public.audit_log(actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'invitation.reissued', 'membership_invitation', v_invitation_id::text,
    jsonb_build_object('email', lower(v_enquiry.email), 'enquiry_id', p_enquiry_id, 'expires_in_days', 30));

  perform public.queue_email('membership_invitation', lower(v_enquiry.email),
    jsonb_build_object('full_name',v_enquiry.full_name,'email',lower(v_enquiry.email),'token',v_token,'expires_at',v_expires,'reissued',true,'_wipe_after_send',jsonb_build_array('token')),
    'membership_invitation:'||v_invitation_id, 1::smallint);

  return v_token;
end;
$$;

-- 2. Welcome / receipt whenever a membership term starts (Razorpay, offline
--    payment, complimentary, upgrade, renewal). A deferred constraint trigger
--    runs at commit, after admin functions have filled in the amount/reason
--    on the new term, and re-reads the final row.
create or replace function public.queue_membership_activated_email()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_term public.membership_terms; v_profile public.profiles; v_email text; v_tier text; v_kind text;
begin
  begin
    select * into v_term from public.membership_terms where id=new.id;
    if not found or v_term.status<>'active' then return null; end if;
    select * into v_profile from public.profiles where id=v_term.member_id;
    select email into v_email from auth.users where id=v_term.member_id;
    select name into v_tier from public.membership_tiers where id=v_term.tier_id;
    v_kind := case
      when exists(select 1 from public.membership_terms t where t.member_id=v_term.member_id and t.id<>v_term.id and t.status='superseded' and t.updated_at>=now()) then 'upgraded'
      when exists(select 1 from public.membership_terms t where t.member_id=v_term.member_id and t.id<>v_term.id) then 'renewed'
      else 'welcome' end;
    perform public.queue_email('membership_activated', v_email, jsonb_build_object(
      'full_name', v_profile.full_name, 'kind', v_kind, 'tier_name', coalesce(v_tier, initcap(replace(coalesce(v_term.plan,'membership'),'_',' '))),
      'member_number', v_profile.member_number, 'founding_sequence', v_profile.founding_member_sequence,
      'starts_at', v_term.starts_at, 'expires_at', v_term.expires_at, 'source', v_term.source,
      'amount_paise', v_term.amount_paise, 'payment_method', v_term.payment_method, 'reference', v_term.transaction_reference),
      'membership_activated:'||v_term.id, 1::smallint);
  exception when others then
    raise warning 'Membership activation email could not be queued: %', sqlerrm;
  end;
  return null;
end; $$;
drop trigger if exists queue_membership_activated_email_trigger on public.membership_terms;
create constraint trigger queue_membership_activated_email_trigger after insert on public.membership_terms
  deferrable initially deferred for each row execute function public.queue_membership_activated_email();

-- 3. Payment-window reminders for members in payment_pending (first payment
--    after accepting an invitation, or renewal after expiry): about 7 days
--    and about 36 hours before the window closes. Hourly; dedupe keys make it
--    idempotent and a new window gets new reminders.
create or replace function public.queue_payment_window_reminders()
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare v_row record; v_stage text; v_count integer := 0;
begin
  for v_row in
    select p.id, p.full_name, p.payment_offer_expires_at, u.email,
      exists(select 1 from public.membership_terms t where t.member_id=p.id) as renewal
    from public.profiles p join auth.users u on u.id=p.id
    where p.app_role::text='member' and p.membership_state::text='payment_pending'
      and p.payment_offer_expires_at > now() and p.payment_offer_expires_at <= now() + interval '7 days'
  loop
    v_stage := case when v_row.payment_offer_expires_at <= now() + interval '36 hours' then 'final' else 'week' end;
    perform public.queue_email('payment_window_reminder', v_row.email,
      jsonb_build_object('full_name', v_row.full_name, 'stage', v_stage, 'renewal', v_row.renewal, 'expires_at', v_row.payment_offer_expires_at),
      format('payment_window:%s:%s:%s', v_row.id, extract(epoch from v_row.payment_offer_expires_at)::bigint, v_stage), 2::smallint);
    v_count := v_count + 1;
  end loop;
  return v_count;
end; $$;

select cron.unschedule(jobid) from cron.job where jobname='oneclub-payment-window-reminders';
select cron.schedule('oneclub-payment-window-reminders','20 * * * *','select public.queue_payment_window_reminders();');

revoke all on function public.approve_enquiry_and_create_invitation(uuid), public.reissue_enquiry_invitation(uuid) from public, anon;
grant execute on function public.approve_enquiry_and_create_invitation(uuid), public.reissue_enquiry_invitation(uuid) to authenticated;
revoke all on function public.queue_membership_activated_email(), public.queue_payment_window_reminders() from public, anon, authenticated;

commit;
