"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { useToast } from "@/components/ui/toast-provider";
import { createClient } from "@/lib/supabase/client";
import { persistent } from "@/lib/utils/toast";
import type { ComplimentaryInvitation, ComplimentaryPreviewRow, ManagedMembershipTier } from "@/types/database";

type ListRow = { name: string; email: string };

const PREVIEW_LABEL: Record<string, string> = {
  new: "Will be invited",
  existing_account: "Already has an account: skipped",
  open_invitation: "Already invited: skipped",
  invalid: "Check the name or email",
  duplicate: "Listed twice: skipped",
  sent: "Invited",
};
const STATUS_LABEL: Record<string, string> = { active: "Sent", used: "Accepted", expired: "Expired", revoked: "Withdrawn" };
// Mirrors the fixed part of the membership_invitation_complimentary email (supabase/functions/send-emails); keep in step.
const termFor = (months: number | null | undefined) => months === 12 ? "a year of complimentary membership" : months ? `${months} months of complimentary membership` : "complimentary lifetime membership";
const defaultMessage = (months: number | null | undefined) => `We would love to invite you to join One Club with ${termFor(months)}.`;
const standardParagraphs = (months: number | null | undefined) => [
  "One Club is a private, invitation-led club in Bangalore that brings its members together through curated gatherings, partner privileges and shared experiences.",
  "Accept your invitation with the private link below and create your account. Your membership begins as soon as you accept, and there is nothing to pay.",
  ...(months ? ["When your complimentary term ends, you are welcome to renew at the usual membership rate; we will remind you beforehand."] : []),
];
const date = (value: string | null) => value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(value)) : "—";

/**
 * Reads a list pasted from Excel (two columns copied together arrive tab-separated) or a CSV file: one person per
 * line, a name and an email in either order. Header rows and blank lines are skipped (a header has no email).
 */
function parseList(textValue: string): ListRow[] {
  return textValue.split(/\r?\n/).map((line) => {
    const cells = line.split(/\t|;|,/).map((cell) => cell.trim().replace(/^"|"$/g, "").trim()).filter(Boolean);
    const email = cells.find((cell) => cell.includes("@")) || "";
    const name = cells.filter((cell) => cell !== email).join(" ").trim();
    return { name, email };
  }).filter((row) => row.email);
}

export function ComplimentaryInvitationsPanel({ tiers, initialInvitations, initialError }: { tiers: ManagedMembershipTier[]; initialInvitations: ComplimentaryInvitation[]; initialError: string }) {
  const eligibleTiers = useMemo(() => tiers.filter((tier) => tier.allocation_limit === null && !["retired", "archived"].includes(tier.status)), [tiers]);
  const [tierId, setTierId] = useState(() => (eligibleTiers.find((tier) => tier.code === "annual") || eligibleTiers[0])?.id || "");
  const [message, setMessage] = useState(() => defaultMessage((eligibleTiers.find((option) => option.code === "annual") || eligibleTiers[0])?.validity_months));
  const [messageEdited, setMessageEdited] = useState(false);
  // For the preview's "valid until" date; read once when the panel opens.
  const [openedAt] = useState(() => Date.now());
  const [note, setNote] = useState("");
  const [validDays, setValidDays] = useState(60);
  const [listText, setListText] = useState("");
  const [preview, setPreview] = useState<ComplimentaryPreviewRow[] | null>(null);
  const [invitations, setInvitations] = useState(initialInvitations);
  const [pending, setPending] = useState(false);
  const [confirmSend, setConfirmSend] = useState(false);
  const [action, setAction] = useState<{ kind: "resend" | "revoke"; invitation: ComplimentaryInvitation } | null>(null);
  const { notify } = useToast();

  const rows = useMemo(() => parseList(listText), [listText]);
  const newCount = preview?.filter((row) => row.status === "new").length || 0;
  const tier = eligibleTiers.find((option) => option.id === tierId);

  async function reloadList() {
    const { data, error } = await createClient().rpc("list_complimentary_invitations");
    if (error) throw new Error(error.message);
    setInvitations(data || []);
  }

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!/\.(csv|txt)$/i.test(file.name)) { notify("Upload a .csv file, or copy the two columns in Excel and paste them into the box.", "error"); return; }
    setListText(await file.text()); setPreview(null);
  }

  async function check() {
    if (!rows.length) { notify("Paste the list first: one person per line, with a name and an email.", "error"); return; }
    setPending(true);
    const { data, error } = await createClient().rpc("preview_complimentary_invitations", { p_rows: rows });
    setPending(false);
    if (error) { notify(error.message, "error"); return; }
    setPreview(data || []);
  }

  async function send() {
    setPending(true);
    const { data, error } = await createClient().rpc("create_complimentary_invitations", {
      p_rows: rows, p_tier_id: tierId, p_message: message, p_note: note, p_valid_days: validDays,
    });
    setPending(false);
    setConfirmSend(false);
    if (error) { notify(error.message, "error"); return; }
    const sent = (data || []).filter((row) => row.status === "sent").length;
    setPreview(data || []);
    setListText("");
    notify(`${sent} complimentary ${sent === 1 ? "invitation" : "invitations"} queued. The emails go out within a few minutes.`, "success", persistent);
    try { await reloadList(); } catch (reloadError) { notify(reloadError instanceof Error ? reloadError.message : "The list could not refresh.", "warning"); }
  }

  async function runAction() {
    if (!action) return;
    setPending(true);
    const supabase = createClient();
    const { error } = action.kind === "resend"
      ? await supabase.rpc("resend_complimentary_invitation", { p_invitation_id: action.invitation.id, p_valid_days: validDays })
      : await supabase.rpc("revoke_complimentary_invitation", { p_invitation_id: action.invitation.id });
    setPending(false);
    if (error) { notify(error.message, "error"); return; }
    notify(action.kind === "resend" ? `A fresh invitation is on its way to ${action.invitation.email}.` : `The invitation for ${action.invitation.email} has been withdrawn.`, "success");
    setAction(null);
    try { await reloadList(); } catch (reloadError) { notify(reloadError instanceof Error ? reloadError.message : "The list could not refresh.", "warning"); }
  }

  const counts = invitations.reduce<Record<string, number>>((total, row) => ({ ...total, [row.status]: (total[row.status] || 0) + 1 }), {});

  return (
    <section className="membership-pricing-control complimentary-invites-next">
      <div className="staff-section-heading">
        <div>
          <p className="eyebrow compact">ADMINISTRATOR ONLY</p>
          <h2>Complimentary invitations</h2>
        </div>
      </div>
      <p className="complimentary-invites-intro-next">Invite people to a free membership. Each person receives a personal email; accepting creates their account and activates the membership straight away, with no payment. It then renews like any other membership.</p>
      {initialError && <p className="form-message" role="alert">{initialError}</p>}

      <div className="event-form-next complimentary-invites-form-next">
        <div>
          <label>Membership<select value={tierId} onChange={(event) => {
            setTierId(event.target.value); setPreview(null);
            if (!messageEdited) setMessage(defaultMessage(eligibleTiers.find((option) => option.id === event.target.value)?.validity_months));
          }}>
            {eligibleTiers.map((option) => <option value={option.id} key={option.id}>{option.name} · {option.validity_months ? `${option.validity_months} months` : "Lifetime"}</option>)}
          </select></label>
          <label>Invitation valid for (days)<input type="number" min={7} max={120} value={validDays} onChange={(event) => setValidDays(Number(event.target.value))} /></label>
        </div>
        <label>Opening of the email ({message.trim().length}/600)<textarea value={message} rows={3} maxLength={600} onChange={(event) => { setMessage(event.target.value); setMessageEdited(true); }}
          placeholder="e.g. As part of your membership at Suvi Retreat, we are delighted to invite you to join One Club with a year of complimentary membership." /></label>
        <div className="complimentary-email-preview-next" aria-label="Email preview">
          <p className="eyebrow compact">EMAIL PREVIEW · {rows[0]?.name ? `as sent to ${rows[0].name}` : "sample"}</p>
          <h3>Welcome, {(rows[0]?.name || "Asha Rao").split(/\s+/)[0]}.</h3>
          <p className="complimentary-email-intro-next">{message.trim() || "Write the opening of the email above."}</p>
          {standardParagraphs(tier?.validity_months).map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          <p>The invitation is personal to {rows[0]?.email || "their email address"} and remains valid until {date(new Date(openedAt + validDays * 864e5).toISOString())}. Please do not forward this email; the link is for you alone.</p>
          <dl><div><dt>Membership</dt><dd>{tier?.name || "—"}</dd></div><div><dt>Duration</dt><dd>{tier?.validity_months ? `${tier.validity_months} months` : "Lifetime"}</dd></div><div><dt>Cost</dt><dd>Complimentary</dd></div></dl>
          <span className="complimentary-email-cta-next">Accept your membership</span>
        </div>
        <label>Internal note (staff only)<input value={note} onChange={(event) => setNote(event.target.value)} placeholder="e.g. Suvi Resort members, December 2026" maxLength={300} /></label>
        <label>People to invite<textarea value={listText} rows={7} onChange={(event) => { setListText(event.target.value); setPreview(null); }}
          placeholder={"In Excel, select the name and email columns, copy, and paste here.\nOne person per line, for example:\nAsha Rao\tasha@example.com"} /></label>
        <div className="complimentary-invites-actions-next">
          <label className="button button-secondary complimentary-file-next">Or upload a .csv file<input type="file" accept=".csv,text/csv,.txt" onChange={readFile} /></label>
          <span>{rows.length} {rows.length === 1 ? "person" : "people"} found</span>
          <button className="button button-secondary" type="button" disabled={pending || !rows.length} onClick={check}>{pending && !confirmSend ? "Checking…" : "Check list"}</button>
          <button className="button button-primary" type="button" disabled={pending || !newCount || !tierId} onClick={() => setConfirmSend(true)}>Send {newCount || ""} {newCount === 1 ? "invitation" : "invitations"}</button>
        </div>
      </div>

      {preview && (
        <div className="complimentary-list-next" aria-live="polite">
          <p className="eyebrow compact">LIST CHECK · {newCount} TO INVITE</p>
          {preview.map((row, index) => (
            <div className={`complimentary-row-next status-${row.status}`} key={`${row.email}-${index}`}>
              <strong>{row.full_name || "(no name)"}</strong><span>{row.email}</span><em>{PREVIEW_LABEL[row.status] || row.status}</em>
            </div>
          ))}
        </div>
      )}

      <div className="complimentary-list-next">
        <p className="eyebrow compact">SENT INVITATIONS · {counts.used || 0} ACCEPTED · {counts.active || 0} WAITING · {counts.expired || 0} EXPIRED</p>
        {invitations.length ? invitations.map((row) => (
          <div className={`complimentary-row-next status-${row.status}`} key={row.id}>
            <strong>{row.full_name || "(no name)"}</strong>
            <span>{row.email}</span>
            <em>{STATUS_LABEL[row.status] || row.status} · {row.status === "used" ? `accepted ${date(row.used_at)}` : row.status === "active" ? `valid until ${date(row.expires_at)}` : `sent ${date(row.created_at)}`}</em>
            <div className="inline-actions-next">
              {(row.status === "active" || row.status === "expired") && <button className="text-action-next" type="button" disabled={pending} onClick={() => setAction({ kind: "resend", invitation: row })}>Resend</button>}
              {row.status === "active" && <button className="text-action-next danger-text" type="button" disabled={pending} onClick={() => setAction({ kind: "revoke", invitation: row })}>Withdraw</button>}
            </div>
          </div>
        )) : <p className="staff-empty">No complimentary invitations have been sent yet.</p>}
      </div>

      <ConfirmationDialog open={confirmSend} title={`Send ${newCount} complimentary ${newCount === 1 ? "invitation" : "invitations"}?`} confirmLabel="Send invitations" pendingLabel="Sending…" pending={pending} onClose={() => setConfirmSend(false)} onConfirm={send}>
        <p>Each person will receive an email inviting them to a free {tier?.name || "membership"} ({tier?.validity_months ? `${tier.validity_months} months` : "lifetime"}), opening with: “{message.trim()}” The link stays valid for {validDays} days.</p>
        <p>People marked as skipped in the list check will not be emailed.</p>
      </ConfirmationDialog>
      <ConfirmationDialog open={Boolean(action)} title={action?.kind === "resend" ? "Send a fresh invitation?" : "Withdraw this invitation?"} confirmLabel={action?.kind === "resend" ? "Send again" : "Withdraw"} pending={pending} onClose={() => setAction(null)} onConfirm={runAction}>
        <p>{action?.invitation.full_name} · {action?.invitation.email}</p>
        <p>{action?.kind === "resend" ? `The earlier link stops working and a new one, valid for ${validDays} days, is emailed.` : "The link stops working immediately. You can send a new invitation later."}</p>
      </ConfirmationDialog>
    </section>
  );
}
