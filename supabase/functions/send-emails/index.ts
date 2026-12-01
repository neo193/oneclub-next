// Sends queued transactional email (public.email_outbox) through Resend.
// Invoked every minute by pg_cron (public.dispatch_email_sender) only when mail is due.
// Deploy with JWT verification OFF; requests are authorised by the shared
// x-email-sender-secret header instead.
//
// Secrets: RESEND_API_KEY, EMAIL_FROM ("One Club <noreply@…>"), EMAIL_CONTACT_ADDRESS,
// SITE_URL (no trailing slash), EMAIL_SENDER_SECRET; optional EMAIL_DAILY_CAP (80),
// EMAIL_LOW_PRIORITY_CAP (50). SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are provided.

const env = (name: string) => { const value = Deno.env.get(name); if (!value) throw new Error(`Missing server secret: ${name}`); return value; };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Payload = Record<string, unknown>;
type Claimed = { id: string; template: string; recipient: string; payload: Payload; attempts: number };
type Email = { subject: string; heading: string; paragraphs: string[]; details?: [string, string][]; cta?: { label: string; url: string } };

const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const text = (payload: Payload, key: string) => String(payload[key] ?? "").trim();
const firstName = (name: string) => name.split(/\s+/)[0] || "there";
const dateOnly = (value: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(value));
const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);
const label = (value: string) => value.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const eventWhen = (value: string) => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).format(new Date(value)).replace(" at ", ", ") + " IST";
const bookingDetails = (p: Payload): [string, string][] => {
  const guests = Array.isArray(p.guests) ? p.guests.map(String).filter(Boolean) : [];
  const details: [string, string][] = [["Event", text(p, "event_title")], ["Date and time", eventWhen(text(p, "starts_at"))], ["Venue", text(p, "venue")], ["Seats", String(p.seats ?? 1)]];
  if (guests.length) details.push([guests.length === 1 ? "Guest" : "Guests", guests.join(", ")]);
  details.push(["Booking reference", text(p, "reference")]);
  return details;
};
const dateTime = (value: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value)) + " IST";

// Template name → content. Paragraph text is escaped when rendered.
const templates: Record<string, (p: Payload, site: string) => Email> = {
  enquiry_received: (p) => ({
    subject: "We have received your enquiry",
    heading: `Thank you, ${firstName(text(p, "full_name"))}.`,
    paragraphs: [
      "Your enquiry to join One Club has reached us. Every enquiry is reviewed personally by our team.",
      "If your enquiry is approved, you will receive a private invitation by email. The invitation remains valid for 30 days.",
      "To make sure it reaches you, please add this address to your contacts and check your junk or spam folder if you have not heard from us.",
    ],
  }),
  staff_new_enquiry: (p, site) => ({
    subject: `New enquiry: ${text(p, "full_name")}`,
    heading: "New membership enquiry",
    paragraphs: ["A new enquiry has been submitted through the website."],
    details: [["Name", text(p, "full_name")], ["Email", text(p, "email")], ["Phone", text(p, "phone")], ["Submitted", dateTime(text(p, "submitted_at"))]],
    cta: { label: "Review enquiries", url: `${site}/staff/invitations` },
  }),
  membership_invitation: (p, site) => ({
    subject: "Your invitation to join One Club",
    heading: `Welcome, ${firstName(text(p, "full_name"))}.`,
    paragraphs: [
      p.reissued ? "Here is a fresh link to your One Club invitation. Any earlier invitation link we sent no longer works." : "We are delighted to let you know that your enquiry to join One Club has been approved.",
      `Use the private link below to create your account and choose your membership. The invitation is personal to ${text(p, "email")} and remains valid until ${dateTime(text(p, "expires_at"))}.`,
      "Please do not forward this email; the link is for you alone.",
    ],
    cta: { label: "Accept invitation", url: `${site}/membership-invite?token=${encodeURIComponent(text(p, "token"))}` },
  }),
  membership_activated: (p, site) => {
    const kind = text(p, "kind"), amount = Number(p.amount_paise || 0), source = text(p, "source");
    const details: [string, string][] = [["Membership", text(p, "tier_name")], ["Member number", text(p, "member_number")]];
    if (p.founding_sequence) details.push(["Founding Member", `#${p.founding_sequence}`]);
    details.push(["Start date", dateOnly(text(p, "starts_at"))], ["Valid until", p.expires_at ? dateOnly(text(p, "expires_at")) : "Lifetime"]);
    if (amount > 0) {
      details.push(["Amount paid", money(amount)]);
      if (text(p, "payment_method")) details.push(["Payment method", label(text(p, "payment_method"))]);
      if (text(p, "reference")) details.push(["Reference", text(p, "reference")]);
    } else if (source === "complimentary") details.push(["Amount", "Complimentary"]);
    const name = firstName(text(p, "full_name"));
    return {
      subject: kind === "upgraded" ? "Your One Club membership has been upgraded" : kind === "renewed" ? "Your One Club membership has been renewed" : "Welcome to One Club: your membership is active",
      heading: kind === "upgraded" ? `Your membership has been upgraded, ${name}.` : kind === "renewed" ? `Welcome back, ${name}.` : `Welcome to One Club, ${name}.`,
      paragraphs: [
        kind === "upgraded" ? `Your membership is now ${text(p, "tier_name")}.` : kind === "renewed" ? "Your membership is active again. Thank you for continuing with us." : "Your membership is now active. We are delighted to welcome you to the club.",
        "Your member portal gives you access to partner benefits, member events, the business directory and concierge support.",
        ...(amount > 0 ? ["Please keep this email as confirmation of your payment."] : []),
      ],
      details,
      cta: { label: "Open member portal", url: `${site}/portal` },
    };
  },
  payment_window_reminder: (p, site) => {
    const renewal = Boolean(p.renewal), final = text(p, "stage") === "final", closes = dateTime(text(p, "expires_at"));
    return {
      subject: renewal ? (final ? "Last chance to renew your One Club membership" : "Renew your One Club membership") : (final ? "Your One Club membership offer closes soon" : "Complete your One Club membership"),
      heading: final ? `Closing soon, ${firstName(text(p, "full_name"))}.` : `A reminder, ${firstName(text(p, "full_name"))}.`,
      paragraphs: [
        renewal ? `Your membership has expired and your renewal window closes on ${closes}.` : `Your invitation has been accepted and your membership offer remains open until ${closes}.`,
        renewal ? "Renew before then to keep your member number and continue enjoying your member privileges." : "Choose your membership and complete payment in the member portal before then to activate your membership.",
        "After this date the offer closes and you would need to contact us to reopen it.",
      ],
      cta: { label: renewal ? "Renew membership" : "Complete membership", url: `${site}/portal` },
    };
  },
  event_booking_confirmed: (p, site) => {
    const amount = Number(p.amount_paise || 0);
    return {
      subject: `Booking confirmed: ${text(p, "event_title")}`,
      heading: `You are booked in, ${firstName(text(p, "full_name"))}.`,
      paragraphs: ["Your place is confirmed. We look forward to welcoming you.", "Any further details about the evening will be shared with confirmed attendees closer to the date."],
      details: [...bookingDetails(p), ["Amount", amount > 0 ? `${money(amount)} paid` : "No charge"]],
      cta: { label: "View my bookings", url: `${site}/portal/events` },
    };
  },
  event_booking_cancelled: (p, site) => {
    const status = text(p, "payment_status"), amount = Number(p.amount_paise || 0);
    return {
      subject: `Booking cancelled: ${text(p, "event_title")}`,
      heading: "Your booking has been cancelled.",
      paragraphs: [
        `As requested, your booking for ${text(p, "event_title")} has been cancelled and your seats released.`,
        status === "refund_pending" ? `Your refund of ${money(amount)} will be processed to your original payment method. We will email you once it has been issued.`
          : status === "paid" ? "As the cancellation was made after the full-refund cutoff, this booking is not eligible for a refund."
          : "No payment was taken for this booking.",
      ],
      details: bookingDetails(p),
      cta: { label: "View events", url: `${site}/portal/events` },
    };
  },
  event_refund_processed: (p, site) => ({
    subject: `Refund issued: ${text(p, "event_title")}`,
    heading: "Your refund has been issued.",
    paragraphs: [
      `We have issued a refund of ${money(Number(p.refund_amount_paise || p.amount_paise || 0))} for your cancelled booking to your original payment method.`,
      "Banks usually take 5 to 7 working days to show the amount in your account.",
    ],
    details: [["Event", text(p, "event_title")], ["Booking reference", text(p, "reference")], ...(text(p, "refund_id") ? [["Refund reference", text(p, "refund_id")] as [string, string]] : [])],
    cta: { label: "View my bookings", url: `${site}/portal/events` },
  }),
  event_cancelled: (p, site) => ({
    subject: `Event cancelled: ${text(p, "event_title")}`,
    heading: `We are sorry, ${firstName(text(p, "full_name"))}.`,
    paragraphs: [
      `We regret to let you know that ${text(p, "event_title")} has been cancelled. We apologise for any inconvenience this causes.`,
      ...(text(p, "reason") ? [`Reason: ${text(p, "reason")}`] : []),
      ["refund_pending", "paid"].includes(text(p, "payment_status"))
        ? `You will receive a full refund of ${money(Number(p.amount_paise || 0))} to your original payment method. We will email you once it has been issued.`
        : "No payment was taken for this booking, so there is nothing further you need to do.",
    ],
    details: bookingDetails(p),
    cta: { label: "View upcoming events", url: `${site}/portal/events` },
  }),
  membership_renewal_reminder: (p, site) => {
    const stage = text(p, "stage"), expires = dateOnly(text(p, "expires_at")), tier = text(p, "tier_name") || "One Club";
    return {
      subject: stage === "final" ? "Your One Club membership expires tomorrow" : stage === "week" ? "Your One Club membership expires in a week" : `Your One Club membership expires on ${expires}`,
      heading: `A note about your membership, ${firstName(text(p, "full_name"))}.`,
      paragraphs: [
        `Your ${tier} membership is valid until ${expires}.`,
        "Renewal opens on that date. You will then have 30 days to renew in the member portal and keep your member number and privileges.",
        "We will email you again as soon as renewal is open.",
      ],
      details: [["Membership", tier], ["Member number", text(p, "member_number")], ["Valid until", expires]],
      cta: { label: "Open member portal", url: `${site}/portal` },
    };
  },
  membership_renewal_open: (p, site) => ({
    subject: "Renew your One Club membership",
    heading: `Renewal is open, ${firstName(text(p, "full_name"))}.`,
    paragraphs: [
      `Your ${text(p, "tier_name") || "One Club"} membership expired on ${dateOnly(text(p, "expired_at"))}.`,
      `You can renew in the member portal until ${dateTime(text(p, "window_closes_at"))}. Renewing keeps your member number and restores your privileges straight away.`,
      "If you do not renew by then, the renewal offer closes and you would need to contact us to reopen it.",
    ],
    details: [["Member number", text(p, "member_number")], ["Renew by", dateTime(text(p, "window_closes_at"))]],
    cta: { label: "Renew membership", url: `${site}/portal` },
  }),
  account_deleted: (p) => ({
    subject: "Your One Club account has been deleted",
    heading: text(p, "full_name") ? `Goodbye, ${firstName(text(p, "full_name"))}.` : "Your account has been deleted.",
    paragraphs: [
      "As requested, your One Club account has been deleted. You can no longer sign in, and your personal details have been removed.",
      "Payment and booking records that we are required to keep have been retained in anonymised form.",
      "If you did not request this, please contact us straight away using the address below.",
    ],
    details: [["Deletion reference", text(p, "deletion_reference")]],
  }),
  event_payment_not_completed: (p, site) => ({
    subject: `Booking not completed: ${text(p, "event_title")}`,
    heading: "We could not complete your booking.",
    paragraphs: [
      `Your payment for ${text(p, "event_title")} reached us after the booking was no longer available, either because the seat hold had expired or because the event was cancelled.`,
      `You will receive a full refund of ${money(Number(p.refund_amount_paise || p.amount_paise || 0))} to your original payment method. We will email you once it has been issued. We apologise for the inconvenience.`,
    ],
    details: [["Event", text(p, "event_title")], ["Booking reference", text(p, "reference")]],
    cta: { label: "View events", url: `${site}/portal/events` },
  }),
};

function render(email: Email, contact: string) {
  const gold = "#b99a62", cream = "#f3eee4", muted = "#aaa298", line = "#2b2720";
  const details = email.details?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;border-top:1px solid ${line};">${email.details.map(([label, value]) => `<tr><td style="padding:12px 0;border-bottom:1px solid ${line};color:${muted};font-size:11px;letter-spacing:.12em;text-transform:uppercase;width:38%;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:12px 0;border-bottom:1px solid ${line};color:${cream};font-size:14px;">${escapeHtml(value)}</td></tr>`).join("")}</table>`
    : "";
  const cta = email.cta ? `<p style="margin:28px 0 8px;"><a href="${escapeHtml(email.cta.url)}" style="display:inline-block;padding:14px 26px;background:${gold};color:#0b0a08;text-decoration:none;font-size:12px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;">${escapeHtml(email.cta.label)}</a></p>` : "";
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>${escapeHtml(email.subject)}</title></head>
<body style="margin:0;padding:0;background:#0b0a08;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0a08;"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;font-family:Helvetica,Arial,sans-serif;">
<tr><td style="padding:0 0 22px;color:${gold};font-size:11px;font-weight:600;letter-spacing:.3em;text-transform:uppercase;">One Club</td></tr>
<tr><td style="padding:36px 32px;border:1px solid ${line};border-top:2px solid ${gold};background:#12110e;">
<h1 style="margin:0 0 20px;color:${cream};font-family:Georgia,'Times New Roman',serif;font-size:28px;font-weight:400;line-height:1.2;">${escapeHtml(email.heading)}</h1>
${email.paragraphs.map((paragraph) => `<p style="margin:0 0 16px;color:${muted};font-size:14px;line-height:1.7;">${escapeHtml(paragraph)}</p>`).join("")}
${details}${cta}
</td></tr>
<tr><td style="padding:22px 4px 0;color:#777066;font-size:11px;line-height:1.7;">This is an automated message from One Club. This mailbox is not monitored; to reach us, please write to <a href="mailto:${escapeHtml(contact)}" style="color:${gold};">${escapeHtml(contact)}</a>.</td></tr>
</table></td></tr></table></body></html>`;
  const plain = [email.heading, "", ...email.paragraphs.flatMap((paragraph) => [paragraph, ""]),
    ...(email.details || []).map(([label, value]) => `${label}: ${value}`), ...(email.details?.length ? [""] : []),
    ...(email.cta ? [`${email.cta.label}: ${email.cta.url}`, ""] : []),
    "—", `This is an automated message from One Club. This mailbox is not monitored; to reach us, please write to ${contact}.`].join("\n");
  return { html, text: plain };
}

async function rpc(name: string, body: unknown) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const response = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.message || `${name} failed (${response.status})`);
  return data;
}

function sameSecret(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0; for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ message: "Method not allowed" }, 405);
  try {
    if (!sameSecret(req.headers.get("x-email-sender-secret") || "", env("EMAIL_SENDER_SECRET"))) return json({ message: "Unauthorised" }, 401);
    const site = env("SITE_URL").replace(/\/+$/, ""), contact = env("EMAIL_CONTACT_ADDRESS"), from = env("EMAIL_FROM"), apiKey = env("RESEND_API_KEY");
    const claimed: Claimed[] = await rpc("claim_outbox_emails", { p_limit: 20, p_daily_cap: Number(Deno.env.get("EMAIL_DAILY_CAP") || 80), p_low_priority_cap: Number(Deno.env.get("EMAIL_LOW_PRIORITY_CAP") || 50) }) || [];
    let sent = 0, failed = 0;
    for (const [index, email] of claimed.entries()) {
      if (index) await sleep(600); // Resend allows about 2 requests per second.
      try {
        const template = templates[email.template];
        if (!template) throw new Error(`Unknown email template: ${email.template}`);
        const content = template(email.payload || {}, site);
        const { html, text: plain } = render(content, contact);
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": email.id },
          body: JSON.stringify({ from, to: [email.recipient], reply_to: contact, subject: content.subject, html, text: plain }),
        });
        const result = await response.json().catch(() => null);
        if (!response.ok) throw new Error(result?.message || `Resend rejected the email (${response.status})`);
        await rpc("complete_outbox_email", { p_id: email.id, p_sent: true, p_provider_message_id: result?.id || null, p_error: null });
        sent++;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown error";
        console.error("Email send failed", { id: email.id, template: email.template, message });
        await rpc("complete_outbox_email", { p_id: email.id, p_sent: false, p_provider_message_id: null, p_error: message }).catch(() => undefined);
        failed++;
      }
    }
    return json({ claimed: claimed.length, sent, failed });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Email sender failed";
    console.error("Email sender failed", { message });
    return json({ message }, 500);
  }
});
