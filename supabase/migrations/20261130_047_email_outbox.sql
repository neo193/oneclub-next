begin;

-- Transactional email foundation.
--   email_outbox      one row per email, written by database functions/triggers
--                     in the same transaction as the action that causes it.
--   email_recipients  staff alert addresses by purpose (set via SQL, never in code).
--   send-emails       Edge Function that claims due rows, sends them through Resend
--                     and records the result. Invoked every minute by pg_cron via
--                     pg_net, only when something is due.
-- Setup values (function URL and shared secret) live in Supabase Vault as
-- 'email_sender_url' and 'email_sender_secret'.

create extension if not exists pg_net;

create table if not exists public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  template text not null check (template ~ '^[a-z0-9_]{3,60}$'),
  recipient text,
  payload jsonb not null default '{}'::jsonb,
  dedupe_key text unique,
  priority smallint not null default 2 check (priority between 1 and 3),
  status text not null default 'pending' check (status in ('pending','sending','sent','failed','skipped')),
  attempts integer not null default 0,
  last_error text,
  provider_message_id text,
  send_after timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists email_outbox_due_idx on public.email_outbox(status, priority, send_after);
create index if not exists email_outbox_sent_idx on public.email_outbox(sent_at) where status='sent';

create table if not exists public.email_recipients (
  purpose text primary key check (purpose ~ '^[a-z0-9_]{3,60}$'),
  address text not null check (address ~* '^[A-Z0-9._%+''-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'),
  updated_at timestamptz not null default now()
);

alter table public.email_outbox enable row level security;
alter table public.email_recipients enable row level security;
revoke all on table public.email_outbox, public.email_recipients from public, anon, authenticated;

-- Priority: 1 = account-critical (invitations, receipts), 2 = normal, 3 = low
-- (acknowledgements). Duplicate dedupe keys are ignored, so callers can queue freely.
create or replace function public.queue_email(p_template text, p_recipient text, p_payload jsonb, p_dedupe_key text default null, p_priority smallint default 2, p_send_after timestamptz default now())
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  insert into public.email_outbox(template, recipient, payload, dedupe_key, priority, send_after, status, last_error)
  values (p_template, nullif(trim(coalesce(p_recipient,'')),''), coalesce(p_payload,'{}'::jsonb), p_dedupe_key, p_priority, coalesce(p_send_after, now()),
    case when nullif(trim(coalesce(p_recipient,'')),'') is null then 'skipped' else 'pending' end,
    case when nullif(trim(coalesce(p_recipient,'')),'') is null then 'No recipient address' end)
  on conflict (dedupe_key) do nothing;
end; $$;

-- Staff alerts go to the address configured for the purpose. With no address
-- configured the row is kept as 'skipped' so it is visible, not lost silently.
create or replace function public.queue_staff_email(p_purpose text, p_template text, p_payload jsonb, p_dedupe_key text default null, p_priority smallint default 2)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_address text;
begin
  select address into v_address from public.email_recipients where purpose=p_purpose;
  insert into public.email_outbox(template, recipient, payload, dedupe_key, priority, status, last_error)
  values (p_template, v_address, coalesce(p_payload,'{}'::jsonb), p_dedupe_key, p_priority,
    case when v_address is null then 'skipped' else 'pending' end,
    case when v_address is null then format('No staff address configured for %s', p_purpose) end)
  on conflict (dedupe_key) do nothing;
end; $$;

-- Called by the Edge Function (service role). Claims due emails, highest
-- priority first, within today's (IST) sending budget: p_daily_cap overall,
-- and low-priority mail only while fewer than p_low_priority_cap were sent.
-- Rows stuck in 'sending' for 10 minutes (crashed run) are reclaimed.
create or replace function public.claim_outbox_emails(p_limit integer, p_daily_cap integer, p_low_priority_cap integer)
returns table(id uuid, template text, recipient text, payload jsonb, attempts integer)
language plpgsql security definer set search_path=public,pg_temp as $$
#variable_conflict use_column
declare v_sent_today integer; v_budget integer;
begin
  select count(*) into v_sent_today from public.email_outbox o
  where o.status='sent' and o.sent_at >= ((now() at time zone 'Asia/Kolkata')::date::timestamp at time zone 'Asia/Kolkata');
  v_budget := least(greatest(p_limit,0), greatest(p_daily_cap - v_sent_today, 0));
  if v_budget = 0 then return; end if;
  return query
  with due as (
    select o.id from public.email_outbox o
    where ((o.status='pending' and o.send_after<=now()) or (o.status='sending' and o.claimed_at < now() - interval '10 minutes'))
      and (o.priority < 3 or v_sent_today < p_low_priority_cap)
    order by o.priority, o.send_after, o.created_at
    limit v_budget
    for update skip locked
  )
  update public.email_outbox o set status='sending', claimed_at=now(), attempts=o.attempts+1
  from due where o.id=due.id
  returning o.id, o.template, o.recipient, o.payload, o.attempts;
end; $$;

-- Records a send result. Failures retry with growing delays (5, 20, 45, 80 min)
-- and are marked 'failed' after the 5th attempt. Sensitive payload keys listed
-- in payload->'_wipe_after_send' (e.g. raw invitation tokens) are removed once sent.
create or replace function public.complete_outbox_email(p_id uuid, p_sent boolean, p_provider_message_id text default null, p_error text default null)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if p_sent then
    update public.email_outbox set status='sent', sent_at=now(), provider_message_id=p_provider_message_id, last_error=null,
      payload = case when payload ? '_wipe_after_send'
        then (payload - array(select jsonb_array_elements_text(payload->'_wipe_after_send'))) - '_wipe_after_send'
        else payload end
    where id=p_id and status='sending';
  else
    update public.email_outbox set
      status = case when attempts>=5 then 'failed' else 'pending' end,
      send_after = now() + make_interval(mins => 5*attempts*attempts),
      last_error = left(coalesce(p_error,'Unknown error'),500)
    where id=p_id and status='sending';
  end if;
end; $$;

-- pg_cron entry point: pings the Edge Function only when an email is due.
create or replace function public.dispatch_email_sender()
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_url text; v_secret text;
begin
  if not exists (select 1 from public.email_outbox where (status='pending' and send_after<=now()) or (status='sending' and claimed_at < now() - interval '10 minutes')) then return; end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name='email_sender_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name='email_sender_secret';
  if v_url is null or v_secret is null then raise warning 'Email sender is not configured in Vault'; return; end if;
  perform net.http_post(url := v_url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type','application/json','x-email-sender-secret',v_secret),
    timeout_milliseconds := 30000);
end; $$;

-- Personal data in the outbox is not kept indefinitely.
create or replace function public.purge_email_outbox()
returns void language sql security definer set search_path=public,pg_temp as $$
  delete from public.email_outbox where status in ('sent','failed','skipped') and created_at < now() - interval '90 days';
$$;

-- Phase 1 emails: enquiry acknowledgement (applicant) and new-enquiry alert (staff).
-- Never blocks the enquiry itself. The public form could otherwise be used to
-- burn the daily budget, so acknowledgements are capped at 20 per hour.
create or replace function public.queue_enquiry_emails()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  begin
    if (select count(*) from public.email_outbox where template='enquiry_received' and created_at > now() - interval '1 hour') < 20 then
      perform public.queue_email('enquiry_received', new.email, jsonb_build_object('full_name', new.full_name), 'enquiry_received:'||new.id, 3::smallint);
    end if;
    perform public.queue_staff_email('staff_enquiries', 'staff_new_enquiry',
      jsonb_build_object('full_name', new.full_name, 'email', new.email, 'phone', new.phone, 'submitted_at', new.created_at),
      'staff_new_enquiry:'||new.id, 2::smallint);
  exception when others then
    raise warning 'Enquiry emails could not be queued: %', sqlerrm;
  end;
  return new;
end; $$;
drop trigger if exists queue_enquiry_emails_trigger on public.enquiries;
create trigger queue_enquiry_emails_trigger after insert on public.enquiries for each row execute function public.queue_enquiry_emails();

select cron.unschedule(jobid) from cron.job where jobname in ('oneclub-email-dispatch','oneclub-email-purge');
select cron.schedule('oneclub-email-dispatch','* * * * *','select public.dispatch_email_sender();');
select cron.schedule('oneclub-email-purge','40 3 * * *','select public.purge_email_outbox();');

revoke all on function public.queue_email(text,text,jsonb,text,smallint,timestamptz), public.queue_staff_email(text,text,jsonb,text,smallint),
  public.claim_outbox_emails(integer,integer,integer), public.complete_outbox_email(uuid,boolean,text,text),
  public.dispatch_email_sender(), public.purge_email_outbox(), public.queue_enquiry_emails() from public, anon, authenticated;
grant execute on function public.claim_outbox_emails(integer,integer,integer), public.complete_outbox_email(uuid,boolean,text,text) to service_role;

commit;
