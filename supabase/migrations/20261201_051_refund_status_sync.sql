begin;

-- Refunds stay 'processing' until Razorpay reports the outcome. Besides the
-- Razorpay webhook, pg_cron now asks the razorpay-payments Edge Function every
-- 5 minutes to re-read processing refunds (only when there are any), so the
-- status - and the member's "refund issued" email - updates without an admin
-- clicking anything. Setup values live in Vault: 'refund_sync_url' (the
-- razorpay-payments function URL) and 'refund_sync_secret' (= REFUND_SYNC_SECRET).

create or replace function public.dispatch_refund_sync()
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_url text; v_secret text;
begin
  if not exists (select 1 from public.refund_requests where status='processing' and razorpay_refund_id is not null) then return; end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name='refund_sync_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name='refund_sync_secret';
  if v_url is null or v_secret is null then raise warning 'Refund sync is not configured in Vault'; return; end if;
  perform net.http_post(url := v_url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type','application/json','x-refund-sync-secret',v_secret),
    timeout_milliseconds := 30000);
end; $$;

select cron.unschedule(jobid) from cron.job where jobname='oneclub-refund-sync';
select cron.schedule('oneclub-refund-sync','*/5 * * * *','select public.dispatch_refund_sync();');

-- Refund queue gains the failure reason so failed refunds can explain themselves.
drop function if exists public.list_refunds_for_admin();
create function public.list_refunds_for_admin()
returns table(
  booking_id uuid, event_id uuid, event_title text, event_cancelled boolean, cancelled_by text,
  member_name text, member_email text, member_number text, amount_paise integer, cancelled_at timestamptz,
  payment_status text, razorpay_payment_id text, razorpay_refund_id text, refund_status text,
  refund_source text, refund_updated_at timestamptz, failure_reason text
)
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not exists(select 1 from public.profiles where id=auth.uid() and app_role::text='admin') then
    raise exception 'Administrator permission required';
  end if;
  return query
  select b.id,e.id,e.title,(e.status='cancelled'),b.cancelled_by,p.full_name,u.email::text,p.member_number,b.amount_paise,b.cancelled_at,b.payment_status,
    pa.razorpay_payment_id,rr.razorpay_refund_id,
    coalesce(rr.status,case when b.payment_status='refunded' then 'processed' else 'requested' end),
    rr.source,rr.updated_at,rr.failure_reason
  from public.event_bookings b
  join public.events e on e.id=b.event_id
  join public.profiles p on p.id=b.member_id
  join auth.users u on u.id=b.member_id
  join lateral (
    select x.id,x.razorpay_payment_id from public.payment_attempts x
    where x.booking_id=b.id and x.status='paid' and x.razorpay_payment_id is not null
    order by x.paid_at desc nulls last limit 1
  ) pa on true
  left join public.refund_requests rr on rr.booking_id=b.id
  where b.status='cancelled' and b.payment_status in ('refund_pending','refunded')
  order by b.cancelled_at asc nulls last;
end; $$;

revoke all on function public.dispatch_refund_sync() from public, anon, authenticated;
revoke all on function public.list_refunds_for_admin() from public, anon;
grant execute on function public.list_refunds_for_admin() to authenticated;

commit;
