# Live setup runbook: manual Supabase, Resend and DNS steps

Everything below was done by hand on the **dev** environment on 2026-11-30. None of it is deployed
by Cloudflare: pushing to GitHub only deploys the website. Repeat these steps on the **live**
Supabase and Resend projects before (or as part of) going live.

Dev and live are fully separate: two Supabase projects and two Resend projects.

> Never paste real keys, secrets or personal email addresses into this file or anywhere else in the
> repository. The repository is public. Placeholders are shown as `<like-this>`.

---

## 0. Before you start (already true on live? check)

- [ ] Live Resend project exists and the live sending domain is **verified** (Resend → Domains).
- [ ] Supabase Auth emails go through Resend: **Authentication → Emails → SMTP Settings** is filled in
      (host `smtp.resend.com`, username `resend`, password = a Resend API key, sender email/name).
      Sender name used on dev: **One Club**.
- [ ] "Confirm email" is enabled in Supabase Auth settings (sign-up confirmation emails).

## 1. DNS (Cloudflare → oneclub.net.in → DNS → Records)

- [ ] A DMARC record exists for the parent domain. It covers subdomains automatically:
      `TXT  _dmarc  "v=DMARC1; p=none; rua=mailto:<report-inbox>"`. Only one `_dmarc` record may exist.
- [ ] Resend's records for the live sending domain are present (e.g. `resend._domainkey`, records under `send`).
      Never edit or delete them.
- [ ] Optional: a `_dmarc.<sending-subdomain>` record with the same value (only silences mail-tester's warning).
- Later: change `rua=` to a Workspace address (DNS is public; a personal address there is visible to anyone), and
  once reports show SPF/DKIM passing, tighten `p=none` → `p=quarantine`.

## 2. Run the database migrations (SQL Editor, in this order)

Paste each file from `supabase/migrations/` into **SQL Editor** and run it. Each one is a single transaction.

| # | File | What it does |
|---|---|---|
| 043 | `20261130_043_public_membership_tiers.sql` | Public tier list for `/membership` |
| 044 | `20261130_044_featured_membership_tier.sql` | Tier short summary + featured tier for the home page |
| 045 | `20261130_045_public_event_summary.sql` | Event short summary + public next-event card data |
| 046 | `20261130_046_auto_complete_past_events.sql` | Auto-completes past published events (runs once immediately, then hourly) |
| 047 | `20261130_047_email_outbox.sql` | Email queue, staff recipients, enquiry emails, cron jobs |
| 048 | `20261130_048_membership_emails.sql` | Invitation, welcome/receipt, payment-window reminders |
| 049 | `20261130_049_event_emails.sql` | Booking confirmed/cancelled, refund issued emails |
| 050 | `20261130_050_event_cancellation_refunds.sql` | Cancel event flow, refund grouping, late-payment fix |

Notes:
- 046 will immediately mark any published event dated before today as **completed**.
- 047 creates the `pg_net` extension and three pg_cron jobs; pg_cron must already be enabled (it is, since migration 017).
- The website code for these features is already live once `develop` is merged/deployed; until each migration is
  run, the related pages show fallbacks or errors (e.g. tier saves fail before 044, event saves error before 045).
  **Run the migrations as soon as the code reaches live.**

## 3. Deploy the `send-emails` Edge Function

1. **Edge Functions → Deploy a new function → Via editor**.
2. Name it exactly `send-emails`; paste `supabase/functions/send-emails/index.ts`; deploy.
3. Open the function's settings and **turn OFF "Verify JWT" / "Enforce JWT verification"**
   (it is protected by a shared secret header instead).
4. Note its URL: `https://<project-ref>.supabase.co/functions/v1/send-emails`
   (project ref = the part after `/project/` in the dashboard URL, also Project Settings → General → Project ID).

## 4. Edge Function secrets (Edge Functions → Secrets)

First generate the shared secret in the SQL Editor and copy the result:

```sql
select encode(extensions.gen_random_bytes(32), 'hex');
```

| Secret | Value |
|---|---|
| `RESEND_API_KEY` | A **new** key from the live Resend project (API Keys → Create; permission "Sending access"; restrict to the domain). Creating a new key does not affect the SMTP key. **Do not delete the SMTP key.** Paste it straight in; Resend only shows it once. |
| `EMAIL_FROM` | `One Club <noreply@<live-sending-domain>>` (name + address in angle brackets, same name as the SMTP sender name) |
| `EMAIL_CONTACT_ADDRESS` | The address members should write to (shown in every email footer and used as Reply-To) |
| `SITE_URL` | Live site URL, no trailing slash, e.g. `https://oneclub.net.in` |
| `EMAIL_SENDER_SECRET` | The value generated above |
| `EMAIL_DAILY_CAP` *(optional)* | Default 80. Resend free plan = 100/day incl. auth emails; raise if the plan is upgraded |
| `EMAIL_LOW_PRIORITY_CAP` *(optional)* | Default 50 (enquiry acknowledgements stop after this many sends per IST day) |

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided automatically.

## 5. Vault entries and staff address (SQL Editor)

```sql
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/send-emails', 'email_sender_url');
select vault.create_secret('<same secret as EMAIL_SENDER_SECRET>', 'email_sender_secret');

insert into public.email_recipients (purpose, address) values ('staff_enquiries', '<staff-address>')
on conflict (purpose) do update set address = excluded.address, updated_at = now();
```

- `staff_enquiries` currently points at the owner's personal address on dev (the admin inbox is kept for partnerships).
  Switch it to the relevant Google Workspace department address when those exist: re-run the `insert … on conflict` line.
- To change a Vault value later: `select vault.update_secret((select id from vault.secrets where name = 'email_sender_url'), '<new value>');`

## 6. Test on live

- [ ] Submit the contact form with an address you can read → applicant acknowledgement + staff alert within ~1 minute.
- [ ] Approve that enquiry → invitation email; "reissue" → fresh-link email, old link stops working.
- [ ] Accept + pay (or record an offline payment) → welcome / receipt email.
- [ ] Book an event → confirmation; cancel → cancellation; refund → "refund issued".
- [ ] mail-tester.com: send the enquiry acknowledgement to its test address; expect 10/10.
- [ ] Check the sender shows as "One Club" (not the bare address).

Troubleshooting queries:

```sql
select template, recipient, status, attempts, last_error, created_at from public.email_outbox order by created_at desc limit 10;
select status, return_message, start_time from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'oneclub-email-dispatch') order by start_time desc limit 5;
select status_code, content, created from net._http_response order by created desc limit 5;
```

## 7. Ongoing rules

- **Every change to `send-emails/index.ts` must be redeployed by hand in both projects** (paste + deploy; leave JWT off).
- **Every new migration must be run by hand in both projects**, in number order.
- Changing an Edge Function secret normally applies within a minute; if not, redeploy the function unchanged.
- Content now public via the admin screens: tier descriptions and short summaries (`/staff/tiers`), event short
  summaries (`/staff/events`). Write them for prospective members.
- Before launch (see CLAUDE.md "Open work"): require tier short summaries for long descriptions; fix
  `process_membership_lifecycle()` only expiring `annual` (planned with Phase 4 emails).

## Cron jobs added (for reference)

| Job | Schedule (UTC) | Does |
|---|---|---|
| `oneclub-event-completion` | `5 * * * *` | Published → completed from the day after the event (IST) |
| `oneclub-email-dispatch` | every minute | Calls `send-emails` only when mail is due |
| `oneclub-email-purge` | `40 3 * * *` | Deletes sent/failed/skipped emails older than 90 days |
| `oneclub-payment-window-reminders` | `20 * * * *` | Queues ~7-day and ~36-hour payment-window reminders |
