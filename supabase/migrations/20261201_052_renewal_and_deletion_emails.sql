begin;

-- Phase 4 transactional email + lifecycle fix.
--  1. process_membership_lifecycle() now expires every member whose term has an
--     expiry date (previously only membership_plan = 'annual'), and emails the
--     member that their 30-day renewal window is open.
--  2. Renewal reminders ~30 days, ~7 days and ~36 hours before expiry (hourly cron).
--  3. "Account deleted" confirmation, queued when the profile is anonymised
--     (while auth.users still holds the address). Earlier outbox rows for that
--     address are scrubbed, and the address is removed from the outbox once sent.

-- Outbox: support removing the recipient address after sending.
create or replace function public.complete_outbox_email(p_id uuid, p_sent boolean, p_provider_message_id text default null, p_error text default null)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if p_sent then
    update public.email_outbox set status='sent', sent_at=now(), provider_message_id=p_provider_message_id, last_error=null,
      recipient = case when payload ? '_wipe_recipient_after_send' then null else recipient end,
      payload = (case when payload ? '_wipe_after_send'
        then (payload - array(select jsonb_array_elements_text(payload->'_wipe_after_send'))) - '_wipe_after_send'
        else payload end) - '_wipe_recipient_after_send'
    where id=p_id and status='sending';
  else
    update public.email_outbox set
      status = case when attempts>=5 then 'failed' else 'pending' end,
      send_after = now() + make_interval(mins => 5*attempts*attempts),
      last_error = left(coalesce(p_error,'Unknown error'),500)
    where id=p_id and status='sending';
  end if;
end; $$;

-- 1. Lifecycle: any member with an expiry date (not only 'annual') expires.
create or replace function public.process_membership_lifecycle()
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_expired integer:=0; v_cancelled integer:=0; v_row record; v_window timestamptz;
begin
  for v_row in
    select p.id, p.full_name, p.membership_expires_at, p.member_number, t.name as tier_name, u.email
    from public.profiles p
    left join public.membership_tiers t on t.id=p.membership_tier_id
    left join auth.users u on u.id=p.id
    where p.app_role::text='member' and p.membership_state::text in ('active','suspended')
      and p.membership_expires_at is not null and p.membership_expires_at<=now()
    for update of p
  loop
    update public.membership_terms set status='expired',updated_at=now()
      where member_id=v_row.id and status='active';
    update public.profiles set membership_state='payment_pending',updated_at=now() where id=v_row.id
      returning payment_offer_expires_at into v_window;
    insert into public.audit_log(actor_id,action,entity_type,entity_id,details)
    values(null,'membership.renewal_payment_opened','member',v_row.id::text,jsonb_build_object('expired_at',v_row.membership_expires_at,'payment_window_days',30));
    begin
      perform public.queue_email('membership_renewal_open', v_row.email, jsonb_build_object(
        'full_name', v_row.full_name, 'tier_name', v_row.tier_name, 'member_number', v_row.member_number,
        'expired_at', v_row.membership_expires_at, 'window_closes_at', v_window),
        format('membership_renewal_open:%s:%s', v_row.id, extract(epoch from v_row.membership_expires_at)::bigint), 1::smallint);
    exception when others then raise warning 'Renewal-open email could not be queued: %', sqlerrm;
    end;
    v_expired:=v_expired+1;
  end loop;

  for v_row in
    select id,payment_offer_expires_at from public.profiles
    where app_role::text='member' and membership_state::text='payment_pending'
      and payment_offer_expires_at is not null and payment_offer_expires_at<=now() for update
  loop
    update public.profiles set membership_state='cancelled',updated_at=now() where id=v_row.id;
    insert into public.audit_log(actor_id,action,entity_type,entity_id,details)
    values(null,'membership.payment_offer_expired','member',v_row.id::text,jsonb_build_object('offer_expired_at',v_row.payment_offer_expires_at));
    v_cancelled:=v_cancelled+1;
  end loop;
  return jsonb_build_object('renewal_windows_opened',v_expired,'expired_offers_cancelled',v_cancelled,'processed_at',now());
end;
$$;

-- 2. Renewal reminders before expiry. Renewal itself opens on the expiry date
--    (payment is only possible in payment_pending), which the email explains.
create or replace function public.queue_membership_renewal_reminders()
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare v_row record; v_stage text; v_count integer := 0;
begin
  for v_row in
    select p.id, p.full_name, p.membership_expires_at, p.member_number, t.name as tier_name, u.email
    from public.profiles p
    join auth.users u on u.id=p.id
    left join public.membership_tiers t on t.id=p.membership_tier_id
    where p.app_role::text='member' and p.membership_state::text='active'
      and p.membership_expires_at > now() and p.membership_expires_at <= now() + interval '30 days'
  loop
    v_stage := case
      when v_row.membership_expires_at <= now() + interval '36 hours' then 'final'
      when v_row.membership_expires_at <= now() + interval '7 days' then 'week'
      else 'month' end;
    perform public.queue_email('membership_renewal_reminder', v_row.email, jsonb_build_object(
      'full_name', v_row.full_name, 'tier_name', v_row.tier_name, 'member_number', v_row.member_number,
      'stage', v_stage, 'expires_at', v_row.membership_expires_at),
      format('membership_renewal:%s:%s:%s', v_row.id, extract(epoch from v_row.membership_expires_at)::bigint, v_stage), 2::smallint);
    v_count := v_count + 1;
  end loop;
  return v_count;
end; $$;

select cron.unschedule(jobid) from cron.job where jobname='oneclub-membership-renewal-reminders';
select cron.schedule('oneclub-membership-renewal-reminders','25 * * * *','select public.queue_membership_renewal_reminders();');

-- 3. Account deletion confirmation. finalize_member_account_anonymization sets
--    profiles.deleted_at before deleting auth.users, so the address is still
--    readable here.
create or replace function public.queue_account_deleted_email()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_email text;
begin
  begin
    if new.app_role::text<>'member' then return null; end if;
    select lower(email) into v_email from auth.users where id=new.id;
    if v_email is null then return null; end if;
    -- Remove the address and personal payload from earlier emails to this member.
    update public.email_outbox set recipient=null, payload='{}'::jsonb,
      status=case when status in ('pending','sending') then 'skipped' else status end,
      last_error=case when status in ('pending','sending') then 'Account deleted' else last_error end
    where lower(recipient)=v_email;
    perform public.queue_email('account_deleted', v_email, jsonb_build_object(
      'full_name', old.full_name, 'deletion_reference', new.deletion_reference, '_wipe_recipient_after_send', true,
      '_wipe_after_send', jsonb_build_array('full_name')),
      'account_deleted:'||new.id, 1::smallint);
  exception when others then
    raise warning 'Account deletion email could not be queued: %', sqlerrm;
  end;
  return null;
end; $$;
drop trigger if exists queue_account_deleted_email_trigger on public.profiles;
create trigger queue_account_deleted_email_trigger after update of deleted_at on public.profiles
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function public.queue_account_deleted_email();

revoke all on function public.complete_outbox_email(uuid,boolean,text,text), public.process_membership_lifecycle(),
  public.queue_membership_renewal_reminders(), public.queue_account_deleted_email() from public, anon, authenticated;
grant execute on function public.complete_outbox_email(uuid,boolean,text,text) to service_role;

commit;
