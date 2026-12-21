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
| 051 | `20261201_051_refund_status_sync.sql` | Automatic refund status sync (cron) + failure reason in refund list |
| 052 | `20261201_052_renewal_and_deletion_emails.sql` | Expiry fix for all tiers, renewal reminders, renewal-open and account-deleted emails |
| 053 | `20261201_053_property_reservations.sql` | Partner property reservations (Phase A): tables, RPCs, 15-minute cron |
| 054 | `20261207_054_reservation_verification_strikes.sql` | Reservations Phase B: digital card passes, /verify, attendance, strikes, flags |
| 055 | `20261207_055_attendance_window_auto_no_show.sql` | Attendance opens 10 min before; automatic no-show; reservations cron every 5 min |
| 056 | `20261217_056_complimentary_invitations.sql` | Complimentary invitations (admin list → personal emails → accept activates the tier free). **Also redeploy `send-emails`** (new `membership_invitation_complimentary` template) |
| 058 | `20261218_058_unconfirmed_attendance_not_a_strike.sql` | Reservations: unrecorded attendance closes as "not confirmed" (no strike), converts earlier automatic no-shows and lifts pauses they caused. **Redeploy `send-emails`** (property email wording) |
| 057 | `20261217_057_complimentary_invitation_message.sql` | Complimentary invitations: editable opening line of the email (replaces "They are members of"). **Redeploy `send-emails` again** after running it |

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

## 4a. Razorpay account, keys and webhooks

- One Razorpay account serves both projects. It has exactly **one key pair per mode** (regenerating replaces the old
  key and immediately breaks every project still using it).
- **Dev**: Test Mode key in `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`. **Main/live before launch**: the same Test Mode
  pair. **Main/live at launch**: switch the dashboard to Live Mode, generate the Live pair, put it in the live project
  only. Never put the Live key in dev.
- After changing keys: redeploy `razorpay-payments` unchanged so it picks them up.
- One webhook **per project** (Test Mode → Account & Settings → Webhooks), URL
  `https://<project-ref>.supabase.co/functions/v1/razorpay-payments`, events **`payment.authorized`, `order.paid`,
  `refund.created`, `refund.processed`, `refund.failed`** (the payment events were added 2026-12-21: they confirm a
  paid order even if the member closed the tab; tick them on existing webhooks too), and a secret you make up
  (e.g. `select encode(extensions.gen_random_bytes(32), 'hex');`), stored as `RAZORPAY_WEBHOOK_SECRET` in that
  project. Each project ignores the other's events. At launch, create the live project's webhook again in **Live Mode**.
- **Live Mode only:** Account & Settings → Payment capture → set **automatic capture** (a second safety net; the
  function also captures authorised payments itself).
- **Live switch-over checklist** (after the policy pages and the live test-data clean-up are done): generate the Live
  key pair → set `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` in the **live** project only → redeploy `razorpay-payments`
  unchanged → create the Live Mode webhook (events above, new secret → `RAZORPAY_WEBHOOK_SECRET` in live) → turn on
  automatic capture → make one small real payment and refund it.
- History (2026-12-01): dev's original keys belonged to a different, unknown Razorpay account; dev payments made
  before the switch exist only there.

## 4b. Redeploy `razorpay-payments` and add the refund sync secret (migration 051 onwards)

1. Generate another secret in the SQL Editor (`select encode(extensions.gen_random_bytes(32), 'hex');`) and add it as
   Edge Function secret **`REFUND_SYNC_SECRET`**.
2. Paste the current `supabase/functions/razorpay-payments/index.ts` into the existing `razorpay-payments` function and
   deploy. **"Verify JWT" must be OFF** for this function (Razorpay webhooks and the refund sync carry no Supabase JWT;
   the function authenticates every request itself).
3. Vault entries (SQL Editor):
   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/razorpay-payments', 'refund_sync_url');
   select vault.create_secret('<same value as REFUND_SYNC_SECRET>', 'refund_sync_secret');
   ```
4. Recommended: Razorpay Dashboard → Settings → Webhooks → add
   `https://<project-ref>.supabase.co/functions/v1/razorpay-payments` with the events listed in 4a (payment and refund
   events) and a secret, stored as Edge Function secret `RAZORPAY_WEBHOOK_SECRET`. With the webhook, payments are
   confirmed and refund statuses update within seconds; without it, page-load recovery and the 5-minute refund sync
   still catch them.

## 5. Vault entries and staff address (SQL Editor)

```sql
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/send-emails', 'email_sender_url');
select vault.create_secret('<same secret as EMAIL_SENDER_SECRET>', 'email_sender_secret');

insert into public.email_recipients (purpose, address) values ('staff_enquiries', '<staff-address>')
on conflict (purpose) do update set address = excluded.address, updated_at = now();
```

From migration 053, concierge alerts (overdue property replies, properties without email) need their own purpose:

```sql
insert into public.email_recipients (purpose, address) values ('staff_concierge', '<concierge-address>')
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

## 6a. Supabase security notices (dashboard only)

Authentication → Emails (or Notifications): enable the "password changed" and "email address changed" notifications
if the dashboard offers them, and check they use the same sender name ("One Club").

## 6c. Branded Supabase Auth email templates

Paste the files in `supabase/email-templates/` into Authentication → Emails (and the security notifications), with
the subjects listed in `supabase/email-templates/README.md`. Check the Site URL first (Authentication → URL
Configuration) — the templates' links and footer use it. Repeat whenever a template file changes.

## 6b. Planned, not yet done: sender logo next to emails

Mail apps show a logo only via their own mechanisms. Order agreed on 2026-11-30:
1. Watch DMARC reports for 1–2 weeks with `p=none`, then tighten to `p=quarantine`.
2. iCloud/Apple Mail: Apple Business Connect → Branded Mail (free; needs DMARC enforcement).
3. Gmail: make the live sending address a Google account (Workspace user, or a free Google account verified via
   temporary Cloudflare Email Routing forwarding) and give it the logo as profile picture.
4. Optional later: BIMI DNS record + SVG Tiny PS logo + CMC/VMC certificate for consistent coverage.

## 6d. Resort subdomain (The Lake Shore by One Club) (Cloudflare → Workers & Pages)

The resort website is part of this app but is served **only** at `resort.oneclub.net.in` (owner's decision:
no separate dev address). The subdomain is attached to both Workers, so a push to `develop` already updates the
live resort site. `src/proxy.ts` serves the resort pages on that host; `/resort/*` on any
other host (dev included) redirects there. Search engines may index it since 2026-12-18 (`RESORT_INDEXABLE` in
`src/lib/resort/site.ts`); it serves `/robots.txt` and `/sitemap.xml`.

- [ ] **Live only:** Workers & Pages → `oneclub-next` → Settings → Domains & Routes → Add → **Custom domain** →
      `resort.oneclub.net.in`. Cloudflare creates the DNS record and certificate. Done on both `oneclub-next` and `oneclub-next-dev` (2026-12-06).

- [ ] **Google Search Console** (search.google.com/search-console, signed in with the club's Google account):
      Add property → **Domain** → `oneclub.net.in` (covers the resort subdomain too) → copy the `google-site-verification=…`
      TXT value → Cloudflare → `oneclub.net.in` → DNS → Add record: Type TXT, Name `@`, Content = that value → back in
      Search Console, Verify. Then Sitemaps → enter `https://resort.oneclub.net.in/sitemap.xml` → Submit, and
      URL inspection → `https://resort.oneclub.net.in/` → Request indexing. If a Domain property for `oneclub.net.in`
      already exists, skip to the sitemap step.
- [ ] Same property, for the One Club site: Sitemaps → submit `https://oneclub.net.in/sitemap.xml`; URL inspection →
      `https://oneclub.net.in/` → Request indexing. (The property was verified automatically by an existing
      `google-site-verification` TXT record on `oneclub.net.in`: never delete it.)
- [ ] Optional: Bing Webmaster Tools → Import from Google Search Console (also feeds DuckDuckGo and others).

## 6e. Resort enquiries → Google Sheet (no Supabase)

The resort's "Enquire now" form is sent by the website's server to a Google Apps Script web app, which adds a row
to a Google Sheet. Code: `docs/resort-enquiries-apps-script.js`. Live only.

- [ ] Make a random secret (keep it out of the repo), e.g. in PowerShell:
      `-join ((48..57)+(65..90)+(97..122) | Get-Random -Count 40 | ForEach-Object {[char]$_})`
- [ ] Create the Google Sheet with the account that should own the enquiries (later: a Workspace account).
      **Extensions → Apps Script** → replace the code with `docs/resort-enquiries-apps-script.js` → Save.
- [ ] Apps Script → **Project Settings** → time zone `(GMT+05:30) India Standard Time`; **Script Properties** →
      add `ENQUIRY_SECRET` = the secret.
- [ ] **Deploy → New deployment** → type **Web app**; Execute as **Me**; Who has access **Anyone** → Deploy →
      allow the permissions → copy the **Web app URL** (ends in `/exec`).
- [ ] Cloudflare → Workers & Pages → `oneclub-next` → Settings → **Variables and Secrets** → add two **Secrets**:
      `RESORT_ENQUIRY_SHEET_URL` = the `/exec` URL, `RESORT_ENQUIRY_SHEET_SECRET` = the secret. Deploy.
- [ ] Test one of each: `resort.oneclub.net.in/stay` (→ **Enquiries** tab), `/celebrations` (→ **Venue
      enquiries**) and `/day-out` (→ **Day out**). Each tab is created on its first enquiry, with "Status" and
      "Notes" columns for the team.
- [ ] **Day-out packages (2026-12-18):** the day-out form sends a new kind (`dayout`). Paste the updated script, save,
      then Deploy → Manage deployments → edit → Version **New version**. Until then day-out enquiries fail with
      "could not be sent". An old **Day visits** tab, if any, is no longer written to; keep or delete it.
- [ ] Set the script up before the venue or day-visit forms existed? Paste the updated script, save, then
      Deploy → Manage deployments → edit → Version **New version**. Until then those enquiries land in the wrong tab.
- After editing the script: Deploy → Manage deployments → edit → Version **New version** (the URL stays the same;
  a *new deployment* gets a new URL that must be copied into Cloudflare again).

## 6f. Partner reservations switch (Cloudflare → Workers & Pages → the Worker → Settings → Variables and Secrets)

Reservations appear only where the Worker has the plain-text variable `RESERVATIONS_ENABLED` = `true`.

- [ ] **Dev (`oneclub-next-dev`):** add `RESERVATIONS_ENABLED` = `true`, then redeploy or push any commit to `develop`.
- **Live (`oneclub-next`):** leave it unset until partner properties are set up and briefed. To switch on later, add the
  same variable there; no code change is needed.

## 7. Ongoing rules

- **Every change to `send-emails/index.ts` or `razorpay-payments/index.ts` must be redeployed by hand in both projects**
  (paste + deploy; JWT verification off for both).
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
| `oneclub-refund-sync` | `*/5 * * * *` | Calls `razorpay-payments` to update processing refunds (only when any exist) |
| `oneclub-membership-renewal-reminders` | `25 * * * *` | Queues ~30-day, ~7-day and ~36-hour renewal reminders |
| `oneclub-property-reservations` | `*/5 * * * *` (from 055) | Escalates overdue replies, expires unanswered requests, marks unrecorded attendance as no-show |
