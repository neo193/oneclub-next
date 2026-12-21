# One Club — project guide

Private, invitation-only membership club website (Bangalore). Public marketing
site + member portal + staff/admin back office. Payments in INR via Razorpay.

## Stack

- **Next.js 16 (App Router) + React 19 + TypeScript (strict)**. Path alias `@/*` → `src/*`.
- **Supabase**: Postgres, Auth (email + password), Edge Functions (Deno). Only the
  public anon key is used by the app — the service role key lives only in Edge Functions.
- **Deployed to Cloudflare Workers** via `vinext` (Vite-based Next adapter):
  `vite.config.ts`, `wrangler.jsonc` (worker `oneclub-next`, staging env `oneclub-next-dev`).
- **Styling**: hand-written CSS classes, not Tailwind utilities (Tailwind is imported
  but components use semantic class names). `src/app/globals.css` (public/auth + shared),
  `src/app/(member)/portal/member.css`, `src/app/(staff)/staff/staff.css`.
  Dark luxury theme; tokens on `:root` (`--black`, `--cream`, `--gold #b99a62`, `--line`, `--max`).
  Fonts: DM Sans (`--font-sans`), Playfair Display (`--font-serif`). Newer classes often end in `-next`.

Commands: `npm run dev`, `npm run typecheck`, `npm run lint`, `npm run build`,
`npm run build:vinext` / `deploy:vinext` (Cloudflare). No test suite exists.
Workflow: nothing is run locally. Run typecheck → lint → build → build:vinext (none need env vars), then push
straight to `develop`; Cloudflare deploys it to the dev subdomain for review. Delete `.next/` and `dist/`
before typecheck/lint — stale build output there makes both fail. New migrations are applied to Supabase by hand.
**Manual Supabase/Resend/DNS steps (migrations to run, Edge Function deploys, secrets, Vault, cron) are recorded in
`docs/live-setup-runbook.md`.** Whenever a change needs a manual step, add it there too, and tell the owner exactly
what to run. Dev and live have both run every manual step up to migration 058 (incl. `staff_concierge` recipient and the
latest `send-emails`); `main` was fast-forwarded to `develop` on 2026-12-18 (4f25cd3, then 6a3205e: day out, search indexing). The dev Worker has
`RESERVATIONS_ENABLED=true`; live does not (reservations hidden on live). Worker variables are set in the Cloudflare
dashboard only: `keep_vars: true` preserves them on deploy, so never add them to `wrangler.jsonc` (public repo, and the
file is shared by both Workers), even though the dashboard offers to.
Release plan: build on `develop`; when the owner is satisfied, fast-forward `main` in one release (membership + resort).
When releasing to `main`, first give the owner the live checklist (new migrations, function redeploys, secrets) and push only once they confirm it is done.

Env: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (required);
optional server-only `CLOUDFLARE_API_TOKEN/ACCOUNT_ID/WORKER_NAME/ZONE_ID` for the diagnostics page,
`RESORT_ENQUIRY_SHEET_URL/SECRET` for resort enquiries (live worker only).

## The core architectural rule: all business logic lives in Postgres RPCs

Tables have RLS on and are revoked from `anon`/`authenticated` (exception: members may
`select` and `update` a whitelisted set of columns on their own `profiles` row). Every read
and write goes through a `security definer` Postgres function that:
1. checks permission itself (`auth.uid()` + `profiles.app_role/staff_role`),
2. validates input and raises human-readable exceptions (the UI shows `error.message` directly in toasts),
3. writes an `audit_log` row for any staff/admin or financial action.

The frontend is therefore thin: server components call `supabase.rpc(...)` for initial data,
client components call `createClient().rpc(...)` for mutations, then `router.refresh()` or reload.
**When adding a feature, the normal shape is: new migration with RPC(s) → add the RPC signature to
`src/types/database.ts` → page (server) + workspace/editor component (client).**

`src/types/database.ts` is hand-maintained (not generated). Add every new RPC's `Args`/`Returns`
there or `supabase.rpc("name")` will not type-check.

## Roles & access

- `app_role`: `member` | `staff` | `admin`. `staff_role` (required iff staff): `general` | `marketing` | `technical`.
- `membership_state`: `none` → `payment_pending` → `active` (↔ `suspended`) → `expired` / `cancelled`.
- DB permission helpers: `can_manage_members()` & `can_manage_partner_content()` = admin or general staff;
  `can_manage_events()` = admin or marketing; `can_view_diagnostics()` = admin or technical;
  `is_staff_or_admin()`; `is_membership_tier_admin()` = admin only.
- Frontend gating mirrors this in `src/lib/staff/navigation.ts` (`staffNavigation` list with
  `adminOnly` / `staffRoles` / `available`). `available:false` hides from nav but the page still works
  (e.g. `/staff/tiers`, reached via "Manage tiers"). Staff pages call `requireStaffWorkspace(path)`
  (`src/lib/staff/access.ts`) which requires the path to exist in `staffNavigation`.
  **New staff page ⇒ add it to `staffNavigation` too.**

## Auth flow (`src/lib/auth`, `src/lib/supabase`, `src/proxy.ts`)

- `src/proxy.ts` (Next 16 middleware) refreshes the Supabase session cookie only for `/portal/*` and `/staff/*`.
- Server: `createClient()` from `@/lib/supabase/server`; client: from `@/lib/supabase/client`.
- `requireProfile(nextPath)` → redirects to `/login?next=…` if not signed in or profile soft-deleted.
  Portal layout bounces non-members to `/staff`; staff layout bounces members to `/portal`.
- Login is a server action (`src/app/(auth)/login/actions.ts`); staff/admin go to `/staff`.
- Email links: Supabase "Reset password" and "Confirm signup" templates link to
  `/auth/confirm?token_hash=…&type=…&next={{ .RedirectTo }}` (server-side `verifyOtp`; works across
  devices and for dashboard-sent emails). `/auth/callback` (PKCE `?code=`) remains for older links.
  `AuthHashHandler` (root layout) catches `#access_token…type=recovery` and `#error=` fragments.
- `/auth/signout` is a POST route.
- `safeInternalPath()` guards all `next=` redirects against open redirects.
- Password recovery: `/forgot-password` → email → `/auth/callback?next=/reset-password`.

## Member lifecycle (end to end)

1. **Enquiry** — public `/contact` form → RPC `submit_enquiry` (anon allowed, 5-min duplicate guard) → `enquiries`.
2. **Approval** — staff `/staff/invitations`: `approve_enquiry_and_create_invitation` returns a random token
   (only its SHA-256 hash is stored, 30-day expiry). The invitation is emailed automatically (migration 048);
   staff can still copy `/membership-invite?token=…` as a fallback. `reissue_enquiry_invitation`, `reject_enquiry` also exist.
3. **Accept** — `InvitationCard`: validates token, user signs up with the invited email (or signs in),
   `accept_membership_invitation` → profile becomes `payment_pending`. A trigger sets
   `payment_offer_expires_at = now()+30 days`.
4. **Pay** — portal shows published tiers (`get_available_membership_tiers`) → Razorpay (below).
   On success `finalize_razorpay_payment` sets state `active`; triggers on `profiles`
   (`prepare_membership_activation`, `record_membership_activation`) assign the member number,
   founding sequence, start/expiry dates, and write a `membership_terms` row.
   Member numbers: `OC-F-000123` (founding, = founding seat #), `OC-M-000045` (others).
5. **Lifecycle cron** (`pg_cron`, hourly at :15) `process_membership_lifecycle()`: any member whose
   `membership_expires_at` has passed (any tier with a validity period; fixed in migration 052) → `payment_pending`
   (30-day renewal window, `membership_renewal_open` email); expired payment offers → `cancelled`.
   Renewal is only possible once expired (payment requires `payment_pending`); early renewal does not exist.
6. **Admin controls** (`/staff/members`, admin only): cancel, revoke offer, change expiry,
   complimentary grant, record offline payment, restore/reopen — all `admin_*` RPCs, reason required, audited.
7. **Upgrade** — active members on a `standard` tier can upgrade to a `premium` tier with
   `upgrades_enabled`; optional credit of the active term's amount (`get_eligible_membership_upgrades`).
7a. **Complimentary invitations (migration 056, 2026-12-17; first use: Suvi Resort members, free annual tier).**
   Admin-only panel on `/staff/invitations` (`ComplimentaryInvitationsPanel`): paste name + email columns from Excel
   (tab-separated) or upload a CSV → `preview_complimentary_invitations` (new / existing_account / open_invitation /
   invalid / duplicate) → `create_complimentary_invitations(rows, tier, message, note, valid_days=60)` (migration 057) creates
   `membership_invitations` rows with `offer_kind='complimentary'`, `offer_tier_id`, `offer_message` (the email's opening
   paragraph, written per batch: resort members, goodwill, corporate…; 20–600 chars; payload key `intro`; 056 rows have
   `offer_source` instead and keep their old sentence), `offer_note` (internal), `invited_name`, and queues `membership_invitation_complimentary`
   (priority 2, raw token wiped after send). The panel previews the email; its fixed paragraphs mirror the template
   (`standardParagraphs` in the panel ↔ `send-emails`), so change both together. Only tiers without an allocation limit. Existing accounts are skipped
   (grant them in `/staff/members` instead). `accept_membership_invitation` activates the tier immediately for a
   complimentary invitation (pending source 'complimentary' → activation triggers → term with amount 0 and the note as
   reason → welcome email "Amount: Complimentary"); standard invitations still go to payment_pending. The invitation
   page reads `get_invitation_offer` (anon). Tracking: `list_complimentary_invitations` (latest per email),
   `resend_complimentary_invitation`, `revoke_complimentary_invitation`. Tested end to end on a local Postgres 18 copy
   of all migrations (stand-ins for auth/cron/net/vault) before release. The member list must never go into the repo.
8. **Account deletion** — member profile page → `get_account_deletion_eligibility` → Edge Function
   `account-deletion` (re-verifies password) → `finalize_member_account_anonymization` (service role):
   anonymises personal data everywhere, keeps financial/booking records, deletes the `auth.users` row.
   Blocked by upcoming bookings or unresolved refunds (member is routed to support with a one-time context token).

## Membership tiers (`membership_tiers`, migration 037)

Admin-configurable products. At most **two published at once** (`display_slot` 1 or 2, unique).
Statuses: draft → published → sold_out (auto when `allocation_limit` reached) / retired.
Seeded: `founding_lifetime` (₹50,000, lifetime, limit fixed at 500, premium) and `annual`
(₹18,000, 12 months, standard). 15-minute seat holds in `founding_membership_reservations`
prevent overselling during checkout. Code still special-cases `code='founding_lifetime'` for
founding sequence numbers and the "Founding Member #N" card.

## Payments — Razorpay (`src/lib/payments/razorpay.ts` + `supabase/functions/razorpay-payments`)

Browser never sees the secret. Flow for both `membership` and `event` purposes:
1. client → Edge Function `{action:"create"}` → function prepares amount via RPC
   (`prepare_membership_tier_payment` or reads the pending booking), creates a Razorpay order,
   inserts `payment_attempts` (status `created`), returns `order_id` + public key.
2. Razorpay Checkout popup (script loaded on demand).
3. client → `{action:"verify"}` → HMAC signature check, fetch payment, capture if only authorized,
   then RPC `finalize_razorpay_payment` (idempotent).
4. `{action:"reconcile"}` runs on page load (portal / events) to recover payments that were
   paid but never verified (e.g. tab closed); since 2026-12-21 it also captures an *authorised* payment rather than
   ignoring it (`capturedPayment()`, shared by verify, reconcile and the webhook). The webhook also handles
   `payment.authorized`, `payment.captured` and `order.paid`: it finds the attempt by order id, captures if needed and
   calls `finalize_razorpay_payment` (idempotent), so a paid order activates without the member's browser. Errors
   return non-2xx so Razorpay retries; orders from the other Supabase project are acknowledged and ignored.
5. Refunds (admin `/staff/refunds`): `refund_issue` / `refund_reconcile`, plus a Razorpay webhook
   (`x-razorpay-signature`) for `refund.*` events → RPC `record_razorpay_refund` → `refund_requests`.
   A refund that already has a Razorpay refund id is never re-issued: both actions re-read it by id and record its
   state; only `failed` refunds can be issued again. Statuses: requested → processing → processed / failed.
   `processing` refunds are synced automatically: the open refunds page polls every 15 s, and pg_cron
   `oneclub-refund-sync` (every 5 min, migration 051) calls the function with `x-refund-sync-secret`
   (`REFUND_SYNC_SECRET`; Vault `refund_sync_url`/`refund_sync_secret`). The page shows Outstanding / Completed
   views, an All / Individual / Events-cancelled-by-One-Club filter, grouped by event, always oldest first.
Amounts are always integer **paise**. Edge Function secrets: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`,
`RAZORPAY_WEBHOOK_SECRET`, plus Supabase URL/anon/service keys.

## Events

`events` (capacity, price, `pricing_model` `per_person` | `fixed_booking`, `max_guests_per_member`,
`booking_closes_at`, `refund_cutoff_at`, `audience` `all_members` | `founding_members`, status).
Member `/portal/events`: event list with search (title/venue/description) and pagination (4 per page);
"My Bookings" tabs with pagination (5 per page); after reserving, the page switches to the right tab and scrolls to
My Bookings so the Pay button is visible.
Member books → `create_event_booking` creates a `pending_payment` booking holding seats for 15 min
(guests in `booking_guests`) → pays → `confirmed`. Free events / complimentary grants
(`grant_complimentary_event_booking`, admin) are confirmed with `payment_status not_required`.
`cancel_event_booking`: paid + before refund cutoff ⇒ `refund_pending` (admin issues refund).
`expire_my_event_reservations` cleans the member's stale holds. Staff (marketing/admin) manage
events at `/staff/events`, including per-event bookings CSV export. Events with bookings can't be
deleted — mark cancelled. A trigger enforces founding-only audience.
Published events auto-complete from the day after the event (IST calendar date) via `complete_past_events()`
(migration 046): hourly pg_cron job `oneclub-event-completion` at :05, and also at the start of every
`list_events_for_management` call. The staff list has a status filter (Published / Draft / Completed /
Cancelled, with counts); the default is the first non-empty of that order. Published and draft are sorted
soonest first, completed and cancelled most recent first. After a save, the filter switches to the saved status.
**Club cancellation (migration 050):** an event with bookings can only be cancelled via `cancel_event(id, reason,
share_reason)` (staff "Cancel event" button + impact dialog from `get_event_cancellation_impact`); a BEFORE trigger
blocks the status-dropdown route and blocks reopening a cancelled event that has bookings. It cancels confirmed
bookings and holds (`event_bookings.cancelled_by = 'club'`), sets paid ones to `refund_pending` (full refund, cut-off
ignored) and emails members. **Refunds are never automatic** — an admin issues them in `/staff/refunds` (grouped by
event, with "Issue all"). `finalize_razorpay_payment` no longer fails when a payment lands after the booking stopped
being payable: it records the payment, marks the booking `refund_pending` (`cancelled_by = 'system'`) and emails the
member (`event_payment_not_completed`). Members see "Cancelled by One Club" in the portal.

## Partners & benefits

`partners` (1) → `benefits` (one benefit per partner in the UI) and `partner_properties`
(locations; one `is_primary`, synced by trigger; reservation email/phone). Members see
`get_active_member_benefit_catalogue` (falls back to older `get_active_member_benefits`).
Managed at `/staff/partners` (general staff/admin), with `check_partner_deletion` prechecks.

**Partner reservations (Phases A and B built, migrations 053–055 and 058; design agreed 2026-12-01).**
**Switch:** shown only where the Worker variable `RESERVATIONS_ENABLED=true` (`src/lib/features.ts`). Dev has it;
live does not, until partners are onboarded. Off = no Reservations menu/page for members or staff and no reservation
buttons on Benefits (guidance box points to concierge). `/staff/partners` reservation settings, the digital card QR and
`/verify` stay on. Turning it on for live is a dashboard change only (runbook 6f). The old itinerary schema from
migration 024 (`partner_itineraries`, `reservation_notifications`, functions like `create_partner_reservation`) is
parked and unused — never build on it. The new system uses `property_reservations` and `*property_reservation*` RPCs:
- A location accepts `visit_types` `stay` (check-in/out date+time, rooms) and/or `visit` (date+time, optional
  service) plus `max_guests` (0–10), set in `/staff/partners` via `set_property_reservation_settings` (needs a
  reservation email or phone). Resorts can take both.
- Member `/portal/reservations`: `get_reservable_properties`, `request_property_reservation` (active members only;
  limits: 2 upcoming stays, 4 upcoming visits, no overlapping stays, ≥1 h ahead, ≤180 days, stays ≤30 nights),
  `list_my_property_reservations`, `cancel_my_property_reservation`, `answer_property_reservation_alternative`.
  `?property=<id>` preselects a property; `?partner=<name>` pre-fills the picker search. The picker (`PropertyPicker`) is a
  search + category chips + Stays/Visits filter over a compact scrolling list, built for 25+ properties. Benefits cards
  show "Request reservation" when the partner has reservable locations (matched by partner name, since the catalogue
  has no partner id) and "Reserve" on each reservable location. Reference codes look like `R-7K3M9Q`.
- Property: emailed private link `/reservation-response?token=…` (token hash on the row, expires 3 days after the
  visit; anon RPCs `get_property_reservation_by_token` / `respond_property_reservation_by_token`): confirm, suggest
  another time, or decline. No partner accounts. Reply due in 4 h (visits) / 24 h (stays), capped before the visit.
- Concierge `/staff/reservations` (general staff/admin): record a phoned-in reply, resend the link, cancel.
  Overdue requests and properties without email alert `email_recipients` purpose **`staff_concierge`**.
- pg_cron `oneclub-property-reservations` (every 15 min): escalate overdue, expire unanswered past their start,
  complete confirmed ones a day after. Account deletion cancels open reservations and tells the property.
- Statuses: requested → confirmed / alternative_proposed (member accepts → confirmed, declines → cancelled) /
  declined; cancelled (member or club), expired, completed. **No money passes through One Club**; a small reservation
  fee may be discussed later if no-shows become a problem.
- **Phase B built (migration 054).** Digital card: My Portal → "Show my verification code" (`DigitalCardPass`) draws a
  QR (npm `qrcode`) of `/verify?pass=…`; `issue_my_card_pass()` creates a 90-second pass (hash in `member_card_passes`),
  renewed every 60 s while open, so screenshots go stale. `/verify` (anon `verify_member_card`, audited) shows valid /
  not valid, name, member number, founding #, tier, member since and the member's reservations from a day before to a
  day after now; the property checks photo ID against the name. Attendance (timing per migration 055): opens 10 min
  before the start for "attended" / "not the member", "did not arrive" only from the start time; recorded on the property's
  link page (`mark_reservation_attendance_by_token`, once, except correcting an automatic mark; note required for misuse)
  or by concierge (`concierge_mark_reservation_attendance`). Unrecorded reservations close at the attendance
  deadline (1 h after a visit, midnight IST after a stay's check-in day; `reservation_attendance_deadline`; cron every
  5 min) as `completed` with `attendance_marked_via = 'auto'`: **"attendance not confirmed", not a strike** (migration
  058, 2026-12-18; under 055 they were no-shows that counted). No member email; concierge sees them in Flags
  (`attendance_unconfirmed`, last 30 days) and the property or concierge can still record the outcome.
  `member_reservation_strikes` ignores `auto` marks. Only property- or concierge-recorded no-shows/misuse are strikes. The member's QR never records attendance — only the
  property's emailed link or concierge can, so members cannot mark themselves present. Statuses add
  `attended` and `no_show` (`misuse_reported` flag). Strikes = no-shows or misuse in the last 180 days not
  `strike_waived` (`member_reservation_strikes`); 2 strikes set `profiles.reservations_paused_at`, and a BEFORE INSERT
  trigger refuses new requests. Concierge: "Waive strike", Flags view (`list_reservation_flags`: paused, strike,
  ≥2 late cancellations, a guest name on ≥3 members' reservations) and "Restore access" (waives the counted strikes).
  Emails: `reservation_strike`, `reservation_access_paused`, `reservation_access_restored`; concierge alerts for
  misuse and pauses. Member page shows a paused / strike notice (`get_my_reservation_access`).
- **Phase C:** physical card QR/NFC — deferred; the owner wants cheap cards first. If cards ever get a QR, it must
  not be a static code (a photo would work forever): point it at the portal or use a revocable per-card code.
- The support topic "Partner property reservation" still exists for anything outside this flow.

## Transactional email (migration 047 + `supabase/functions/send-emails`)

Separate Supabase + Resend projects for dev and live. Supabase Auth emails (signup confirm, password
reset) already go through Resend via custom SMTP. Resend free plan: 100/day, 3,000/month (shared with auth mail).
- Never send mail from the frontend. Database functions/triggers call `queue_email(template, recipient,
  payload, dedupe_key, priority)` or `queue_staff_email(purpose, …)` in the same transaction as the action.
  `dedupe_key` is unique (duplicates are ignored). Priority 1 = account-critical, 2 = normal, 3 = low.
- **Staff alert addresses live in `email_recipients` (purpose → address), set by SQL — never in code
  (public repo).** Currently the owner's personal address for testing; to be switched to Google Workspace
  department addresses later. No address → row stored as `skipped`.
- pg_cron `oneclub-email-dispatch` (every minute) → `dispatch_email_sender()` → pg_net POST to the Edge Function
  (URL + shared secret in Vault: `email_sender_url`, `email_sender_secret`) only when mail is due.
  `send-emails` (JWT verification off, checks `x-email-sender-secret`) claims via `claim_outbox_emails`
  (daily cap 80, low priority stops at 50 — IST day), renders templates, sends via the Resend API
  (`Idempotency-Key` = outbox id), records via `complete_outbox_email` (5 attempts, growing backoff).
  Payload keys listed in `_wipe_after_send` are removed once sent (for raw tokens). Rows purged after 90 days.
- Templates are in `send-emails/index.ts` (`templates` map; shared dark/gold layout + plain text; footer says the
  noreply inbox is unmonitored and gives `EMAIL_CONTACT_ADDRESS`). Secrets: `RESEND_API_KEY`, `EMAIL_FROM`,
  `EMAIL_CONTACT_ADDRESS`, `SITE_URL`, `EMAIL_SENDER_SECRET` (+ optional caps). Edge Functions are deployed by
  the owner (not by Cloudflare) — a changed function must be redeployed in both projects.
- All emails set Reply-To to `EMAIL_CONTACT_ADDRESS`.
- Supabase Auth's own emails (signup, reset, change email, magic link, invite, password/email-changed notices) use
  the same layout from `supabase/email-templates/*.html`, pasted into the dashboard by hand (see its README).
  Keep both layouts in sync when either changes.
- Rollout (must-haves only, test each phase before the next): **Phase 1 done** — enquiry acknowledgement
  (priority 3, max 20/hour) + `staff_enquiries` alert, via trigger on `enquiries`. **Phase 2 done (048)** —
  `membership_invitation` queued inside approve/reissue RPCs (raw token wiped after send; copy-link fallback),
  `membership_activated` (welcome/upgraded/renewed + receipt) from a *deferred* constraint trigger on
  `membership_terms` insert (admin functions set amount after insert), `payment_window_reminder` hourly cron
  `oneclub-payment-window-reminders` (~7 days and ~36 h before `payment_offer_expires_at`; first payment vs renewal).
  **Phase 3 done (049)** — deferred constraint trigger on `event_bookings` (status → confirmed: `event_booking_confirmed`;
  confirmed → cancelled by member: `event_booking_cancelled`), trigger on `refund_requests` (→ processed:
  `event_refund_processed`). `event_cancelled` is queued by `cancel_event()` (migration 050), and
  `event_payment_not_completed` by `finalize_razorpay_payment`. **Phase 4 done (052)** — `membership_renewal_reminder`
  (hourly cron `oneclub-membership-renewal-reminders`; ~30 days / ~7 days / ~36 h before expiry, active members),
  `membership_renewal_open` (from the lifecycle job), `account_deleted` (trigger on `profiles.deleted_at`, fires while
  `auth.users` still exists; scrubs earlier outbox rows for that address; `_wipe_recipient_after_send` removes the
  address once sent). Supabase password/email-change notices are a dashboard setting (owner to enable).
  **Next:** good-to-have emails (see the list agreed on 2026-11-30: invitation expiring, new event announcement,
  event reminder, hold expired, support ticket emails, staff action alerts, admin membership changes, enquiry declined).

## The Lake Shore by One Club — resort website (resort.oneclub.net.in)

The flagship resort (18 acres of trees and **one** lake near Bangalore, being restored; guests currently stay in the
villa) has its own public site inside this app. **Name (decided 2026-12-06): "The Lake Shore by One Club".** Use the full
name only in the home hero eyebrow, the home page title, the default title and the footer (brand block + copyright);
everywhere else (header, page title template "%s | The Lake Shore", body copy) use "The Lake Shore".
**Copy rules (owner, 2026-12-04):** the forest theme is visual only (colours, fonts, photos) — never write "forest"
(or "woodland", "jungle") in the copy. Always "the lake", singular. Tone: nature, close to the city yet apart
from it, relaxing, unhurried; feel premium without saying "premium" or "luxury".
- Pages live in `src/app/(resort)/resort/` (home, `estate`, `stay`, `celebrations`, `activities`, `day-out`, `enquire`) with their own layout,
  header/footer (`src/components/resort/`) and stylesheet `resort.css` (all classes `resort-*`, scoped under `.resort`).
- **Served only at `resort.oneclub.net.in` — no separate dev address (owner's decision 2026-12-04).** The subdomain is
  attached to both the `develop` and `main` Workers, so **a push to `develop` updates the live resort site immediately**
  (corrected by the owner 2026-12-06). Treat resort commits to `develop` as live releases. Routing: `src/proxy.ts` rewrites every path on that host to
  `/resort/...` (and redirects `/resort/...` there back to the root); `/resort/*` on any other host (dev included)
  308-redirects to the resort domain. The proxy matcher now covers all pages, but only `/portal` and `/staff` touch
  Supabase. Resort pages link with plain `<a href="/stay">` (root paths on the resort domain).
- **Stands on its own (owner's decision 2026-12-04): no Supabase, no member/portal flows — it's for anyone booking
  a stay, not a membership funnel.** The only link to One Club is the gold "Membership" link / "Discover One Club"
  button → `ONE_CLUB_HOME` (`https://oneclub.net.in/`). Never send resort visitors to other One Club pages.
- Theme "Silver Forest" (moodboard agreed 2026-12-04): forest greens `#0d1411`/`#1a2520`/`#34433a`, silver
  `#bfc4c3` accent, Cormorant Garamond headings (`--font-resort-serif`) + DM Sans. **Silver logo
  (`oneclub-logo-silver-transparent.png`) for the resort; gold only for membership** (gold "Membership" link,
  membership panels).
- Navigation marks the current page with `aria-current="page"` (header, full-screen menu, footer) via
  `useResortPath()` (`src/components/resort/use-resort-path.ts`, strips the `/resort` rewrite prefix). Styled in the
  "Motion" section of `resort.css`: underline + brighter text on desktop, silver italics with a rule in the menu.
- Motion (2026-12-06): CSS load-in for the header, hero photo (settle from 1.06) and hero lines (staggered);
  scroll reveals via `ResortMotion` (`src/components/resort/resort-motion.tsx`, `TARGETS` list; only hides
  elements that start below the fold; nothing without JS); hover underlines and a slight card photo zoom.
  All of it is off under `prefers-reduced-motion`. Keep new motion subtle and slow (`--r-ease`).
- Local testing: the resort only renders for host `resort.oneclub.net.in`. Run a production build (`next build` +
  `next start`; the dev server blocks its JS for that host) and use Chrome with
  `--host-resolver-rules="MAP resort.oneclub.net.in 127.0.0.1"` → `http://resort.oneclub.net.in:<port>/`.
- Photos: `ResortPhoto` shows a toned placeholder until given `src`. Originals (60 MP) live outside the repo in
  `D:\One Club\Lake Shore` (owner's picks from `Resort Images`); web copies go in `public/assets/resort/` at
  1800 px wide (hero 2560), JPEG q78, **metadata stripped** (no GPS). Only place a photo where it shows that thing;
  slots with no matching photo stay placeholders until the next shoot (2026-12-18: rain dance, badminton, the lakeside
  lawn and wedding setup). `/stay` shows the villa as a `ResortGallery` (`src/components/resort/resort-gallery.tsx`,
  owner's request 2026-12-18): the outside first, then 7 interiors (`villa-*.jpg`, camera originals `_DSC9085`–`_DSC9142`,
  cropped 5:4); slides on every 2 s with previous/next buttons, arrow keys and swipe, and a pause button; waits on hover,
  focus, off screen and hidden tabs; starts paused under reduced motion; loads each photo only when it is next. Zipline, ATV, game room and cricket photos (2026-12-14) come from the camera
  originals (`_DSC9005`–`_DSC9068`, cropped 5:4, colours untouched); the owner also has ChatGPT-edited versions of that
  shoot — never use those (AI-generated per their C2PA data, low resolution, invented light and skies). Never replace a
  photo already on the site unless asked. Alt text (`label`) must describe the actual photo. Unconfirmed facts are shown in [brackets]
  (villa details on `/stay`). Indexed since 2026-12-18 (`RESORT_INDEXABLE = true` in `src/lib/resort/site.ts`); the resort serves its own
  `/robots.txt` and `/sitemap.xml` (route handlers in `src/app/(resort)/resort/`). **A new resort page must be added to
  `RESORT_PAGES`** (the sitemap list). Link previews use the layout's Open Graph block (lake-at-dusk photo).
- Enquiries (the site's only backend): three self-contained forms, each bound to its own server action:
  stay (`ResortEnquiryForm`, `enquire/actions.ts`, on `/stay#stay-enquiry`), venue (`ResortVenueForm`,
  `celebrations/actions.ts`, occasion list in `src/lib/resort/venue.ts`) and day out (`ResortDayOutForm`,
  `day-out/actions.ts`, on `/day-out#day-out-enquiry`). `/enquire` is a chooser (`ResortEnquiryChooser`, options in
  `src/lib/resort/enquiry-types.ts`, `?type=stay|venue|day`) that shows the same forms. All share
  `src/lib/resort/enquiry-sheet.ts` (validation, honeypot, `sendToSheet(kind, …)`) → POST to a Google Apps Script web
  app (`docs/resort-enquiries-apps-script.js`) that appends to a tab chosen by `kind`, not page: `stay` → "Enquiries",
  `venue` → "Venue enquiries", `dayout` → "Day out" (the old pick-your-activities "Day visits" form and tab were retired
  2026-12-18). Worker secrets: `RESORT_ENQUIRY_SHEET_URL`, `RESORT_ENQUIRY_SHEET_SECRET` (runbook 6e). A changed
  script must be redeployed as a new version by the owner. Results show in the shared toast banner, restyled silver
  on resort pages via `body:has(.resort)`.
- Celebrations (owner's current focus, 2026-12-04): private lawn beside the lake for weddings, birthdays and other
  celebrations; venue details (guests, catering, décor, timings) are [To be confirmed].
- Activities (`/activities`, renamed from "Adventures" 2026-12-04) shows **some of the many activities** (owner,
  2026-12-18): zipline (~300 m over the full length of the lake), the ATV track, kayaking, the game room (foosball,
  table tennis), the pool, rain dance, badminton and cricket. Many more are planned, so never promise to describe every
  activity; add one only when it has a real photo (no new placeholders; the speedboat is a likely next addition). It
  links to Day out and no longer has a form.
- **Day out (`/day-out`, owner's package list 2026-12-18; data in `src/lib/resort/day-out.ts`).** No pick-your-own
  activities: three packages per person, excluding GST, each with welcome drink, veg and non-veg buffet lunch, evening
  snacks and tea. Package 1 ₹1,300: game room, outdoor games (badminton, volleyball, cricket), pool, rain dance,
  kayaking, rope activity, target shooting and archery. Package 2 ₹1,800: Package 1 + zipline, ATV, speedboat.
  Package 3 ₹3,000: Package 2 + pedal boat (more to come, e.g. a jet ski under discussion). The page lists every
  activity per package (highlighting what each adds) plus volleyball, rope, target shooting, archery, speedboat and pedal
  boat, which are not on `/activities`. The form takes a count per package (all start at 0; a group may mix packages)
  and shows a running estimate "excluding GST"; the server action re-checks counts and recalculates the estimate.
  **Groups of more than 20** (`LARGE_GROUP_LIMIT`) and company outings contact sales directly
  (`sales-lakeshore@oneclub.net.in`, +91 99803 54716; custom pricing, breakfast if they ask); the form refuses them.
  No children's prices: children may join any activity their group has paid for (the group signs a waiver), so
  never write a blanket age limit — only "some adventure activities" are 10+ with a 120–140 cm minimum height.
  Stay guests mention activities in their stay enquiry.
  **Meals:** stays: breakfast, lunch, evening snacks + high tea, dinner (all included; say "included" only in the
  "Meals" row on `/stay`, and never "free"). Day out: as in the packages; breakfast and dinner only on request at
  additional cost, asked for when confirming the booking.
  **Confirmed facts (2026-12-10):** villa 3 bedrooms, 2 adults per bedroom + extra beds on request, check-in 11 am /
  check-out 10 am. Lawn up to 1,000 guests; outside caterers only (the estate restaurant cooks for its own guests);
  outside decorators, equipment on request at extra cost; the lawn is booked for the day, any finish time.
  Zipline/ATV/kayaking/sports/game room 10 am–5:30 pm for day visitors (the game room stays available to stay guests
  into the night, equipment from reception — so never tie game-room copy to a time); pool from 2:30 pm, rain dance
  from 4 pm.

## Other features

- **Enquiries list** (`/staff/invitations`): Open (new + contacted) / Approved / Rejected / Archived filter with counts,
  opening on the first non-empty view; 10 per page; an enquiry handled in the current view stays visible until the view changes.
- **Support**: members `/portal/support` (one open ticket per category, `list_my_support_requests`).
  Topics offered per membership state live in `src/lib/support/topics.ts` (UI-only rule; the DB accepts any
  valid category). `?category=` preselects a topic if allowed, otherwise "Select a topic…".
  staff `/staff/support` (general/admin) change status open → in_progress → resolved → closed.
- **Business directory** (`business_profiles`): reciprocal opt-in — only active members with a
  *published* profile can search (`search_business_directory`). `/portal/business-profile`, `/portal/directory`.
- **Admin overview** `/staff/overview` and **diagnostics** `/staff/diagnostics` both read
  `get_technical_diagnostics()`; diagnostics also uses `src/app/api/technical-diagnostics/route.ts`
  (Supabase health + optional Cloudflare API metrics).
- Public next-event card `UpcomingEventCard` (`variant="home"` on the home page, `"panel"` on `/events`) uses
  `get_public_upcoming_event` (anon, reshaped in migration 045): title, summary (`events.short_summary`, falls
  back to description), venue, `starts_at` shown as a **date only**, and audience → "Members only" /
  "Founding members only" badge. Price, time, capacity, availability and deadlines stay private.
  No upcoming event or error → general "next gathering is being planned" card. The staff event editor saves
  the short summary via `set_event_short_summary` after `save_event` (same pattern as `set_event_audience`).
- Public `/membership` is generic copy plus a "Currently offered" section (`PublicMembershipTiers`)
  fed by `get_public_membership_tiers` (anon, migration 043): name, description, price, validity and a
  `limited` flag only — never codes, ids or seat counts. The section hides itself if no tier is published.
  Tier descriptions written in `/staff/tiers` are therefore public.
- Home page membership card (`FeaturedMembershipCard`) uses `get_public_featured_membership_tier` (anon,
  migration 044): one published tier, premium first by slot, else standard; returns name, `short_summary`
  (falls back to description), validity, `limited` and `other_options` (>1 published). **No price on the
  home page** (user decision). No tier published or error → general card. Classification never leaves the DB.

## Directory map

```
src/app/(public)/      marketing pages (static copy) — home, about, membership, benefits, partners, events, contact, privacy, terms
src/app/(auth)/        login (+server action), forgot/reset password, membership-invite
src/app/(member)/portal/  member portal pages (server components; each calls requireProfile)
src/app/(staff)/staff/    staff workspaces (server components; requireStaffWorkspace)
src/app/(resort)/resort/  The Lake Shore (resort) site, served on the resort subdomain via src/proxy.ts
src/app/auth/          callback + signout route handlers
src/app/api/           technical-diagnostics route
src/components/{public,auth,member,staff,layout,ui}/  client components; *-workspace.tsx = staff UIs
src/components/ui/     Button, ConfirmationDialog (native <dialog>), PasswordInput, ToastProvider (useToast().notify)
src/lib/               supabase clients, auth helpers, staff nav/access, razorpay client, env
src/types/database.ts  hand-written Supabase types for tables/RPCs used by the app
supabase/migrations/   numbered SQL migrations (YYYYMMDD_NNN_name.sql); 030 is intentionally absent
supabase/functions/    razorpay-payments, account-deletion, send-emails (Deno edge functions)
```

## Conventions

- Migrations: wrapped in `begin; … commit;`, `create or replace function … security definer set search_path=public,pg_temp`,
  then `revoke all … from public,anon; grant execute … to authenticated;`. Changing a function's return
  columns requires `drop function` first. Never edit an applied migration — add a new numbered one.
- Older baseline RPCs predate migration 001 and are not fully versioned (see `supabase/README.md`).
- UI copy is British English ("authorised", "enquiry", "catalogue"); money via `Intl.NumberFormat("en-IN", INR)`;
  dates in `Asia/Kolkata`.
- Feedback: **every result of a user action goes in the banner**, never small inline text:
  `useToast().notify(message, "success"|"error"|"warning"|"info", duration?)`. For important
  confirmations pass `persistent` (from `@/lib/utils/toast`) so the banner stays until dismissed or the user navigates to another page.
  Messages passed via the URL (e.g. `/login?password=updated`) use `<UrlNotice>` (`src/components/ui/url-notice.tsx`).
  The banner is a manual popover, so it shows above open `<dialog>`s. Inline text is only for "in progress" states.
  Destructive actions use `ConfirmationDialog`.
- Pages set `robots: { index: false }` for anything private. Search: `oneclub.net.in/robots.txt` and `/sitemap.xml` are
  route handlers in `src/app/` (`src/lib/site.ts`); any other host (the dev Worker) gets `Disallow: /`. **A new public
  page must be added to `SITE_PAGES`** (resort pages: `RESORT_PAGES`). Both sites are in one Search Console Domain
  property, `oneclub.net.in` (auto-verified by an existing DNS TXT record: never delete it).

## Open work (agreed, not yet done)


- `/terms` and `/privacy` are initial drafts. Before launch, rewrite with generic copy: no specific tier
  names or amounts.
- Partner reservations Phase C (see Partners & benefits).
- **Deferred until launch, or until someone other than the owner manages tiers** (today the owner alone
  edits `/staff/tiers`): make the tier short summary required in `save_membership_tier` when the description
  is longer than ~160 characters. Without it the home page card line-clamps the description at 4 lines and
  can cut mid-sentence. Enforce it in the DB (new migration), not just the form.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
