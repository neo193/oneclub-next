"use client";

import { useEffect, useMemo, useState } from "react";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { useToast } from "@/components/ui/toast-provider";
import { createClient } from "@/lib/supabase/client";
import type { ConciergeReservation, ReservationResponse } from "@/types/database";

const when = (value: string | null) => value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value)) : "—";
const label = (value: string) => value.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
const time = (value: string | null) => value ? new Date(value).getTime() : 0;

type View = "attention" | "member" | "confirmed" | "closed";
const views: { value: View; label: string; statuses: ConciergeReservation["status"][] }[] = [
  { value: "attention", label: "Awaiting property", statuses: ["requested"] },
  { value: "member", label: "Awaiting member", statuses: ["alternative_proposed"] },
  { value: "confirmed", label: "Confirmed", statuses: ["confirmed"] },
  { value: "closed", label: "Closed", statuses: ["declined", "cancelled", "expired", "completed"] },
];

export function ConciergeReservationsWorkspace({ initialReservations, initialError }: { initialReservations: ConciergeReservation[]; initialError: string }) {
  const { notify } = useToast();
  const [rows, setRows] = useState(initialReservations);
  const [view, setView] = useState<View>("attention");
  const [pending, setPending] = useState(false);
  const [replyTarget, setReplyTarget] = useState<ConciergeReservation | null>(null);
  const [replyAction, setReplyAction] = useState<ReservationResponse>("confirm");
  const [cancelTarget, setCancelTarget] = useState<ConciergeReservation | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  useEffect(() => { if (initialError) notify(initialError, "error"); }, [initialError, notify]);

  async function load(success?: string) {
    const { data, error } = await createClient().rpc("list_property_reservations_for_concierge");
    if (error) throw new Error(error.message);
    setRows(data || []);
    if (success) notify(success, "success");
  }

  // Overdue first, then the soonest visit; closed ones most recent first.
  const visible = useMemo(() => {
    const statuses = views.find((item) => item.value === view)!.statuses;
    const list = rows.filter((row) => statuses.includes(row.status));
    return view === "closed" ? list.sort((a, b) => time(b.starts_at) - time(a.starts_at))
      : list.sort((a, b) => Number(b.overdue) - Number(a.overdue) || time(a.starts_at) - time(b.starts_at));
  }, [rows, view]);
  const count = (value: View) => rows.filter((row) => views.find((item) => item.value === value)!.statuses.includes(row.status)).length;
  const overdue = rows.filter((row) => row.overdue).length;

  async function recordReply(form: HTMLFormElement) {
    if (!replyTarget) return;
    const values = new FormData(form);
    const iso = (name: string) => { const value = String(values.get(name) || ""); return value ? new Date(value).toISOString() : null; };
    setPending(true);
    try {
      const { error } = await createClient().rpc("concierge_respond_property_reservation", {
        p_id: replyTarget.id, p_action: replyAction, p_note: String(values.get("note") || "").trim() || null,
        p_reason: replyAction === "decline" ? String(values.get("reason") || "").trim() : null,
        p_proposed_starts_at: replyAction === "propose" ? iso("proposed_start") : null,
        p_proposed_ends_at: replyAction === "propose" && replyTarget.kind === "stay" ? iso("proposed_end") : null,
      });
      if (error) throw new Error(error.message);
      setReplyTarget(null);
      await load(`${replyTarget.reference}: reply recorded and the member emailed.`);
    } catch (error) { notify(error instanceof Error ? error.message : "The reply could not be recorded.", "error"); }
    finally { setPending(false); }
  }

  async function resend(row: ConciergeReservation) {
    setPending(true);
    try {
      const { error } = await createClient().rpc("concierge_resend_property_link", { p_id: row.id });
      if (error) throw new Error(error.message);
      notify(`A fresh link for ${row.reference} has been emailed to ${row.property_email}. The previous link no longer works.`, "success", 8000);
    } catch (error) { notify(error instanceof Error ? error.message : "The link could not be resent.", "error"); }
    finally { setPending(false); }
  }

  async function cancel() {
    if (!cancelTarget) return;
    setPending(true);
    try {
      const { error } = await createClient().rpc("concierge_cancel_property_reservation", { p_id: cancelTarget.id, p_reason: cancelReason.trim() });
      if (error) throw new Error(error.message);
      const reference = cancelTarget.reference;
      setCancelTarget(null); setCancelReason("");
      await load(`${reference} cancelled. The member and the property have been emailed.`);
    } catch (error) { notify(error instanceof Error ? error.message : "The reservation could not be cancelled.", "error"); }
    finally { setPending(false); }
  }

  return <div className="staff-workspace">
    <div className="staff-toolbar">
      <div className="refund-view-next" role="group" aria-label="Reservation view">
        {views.map((item) => <button type="button" key={item.value} aria-pressed={view === item.value} onClick={() => setView(item.value)}>{item.label}<span>{count(item.value)}</span></button>)}
      </div>
      <button className="button button-secondary" type="button" onClick={() => load().catch((error) => notify(error.message, "error"))}>Refresh</button>
    </div>
    {overdue > 0 && <p className="concierge-overdue-next">{overdue} {overdue === 1 ? "request is" : "requests are"} past the response deadline. Call the property and record their reply.</p>}
    <div className="refund-list-next">
      {visible.length === 0 ? <p className="staff-empty">Nothing here.</p> : visible.map((row) => <article className={`concierge-card-next${row.overdue ? " overdue" : ""}`} key={row.id}>
        <div>
          <p className="eyebrow compact">{row.reference} · {label(row.status)}{row.overdue ? " · OVERDUE" : ""}{row.responded_via === "concierge" ? " · via concierge" : ""}</p>
          <h2>{row.property_name}</h2>
          <p>{row.partner_name} · {row.kind === "stay" ? `Stay, ${row.rooms} ${row.rooms === 1 ? "room" : "rooms"}` : row.service || "Visit"}</p>
          <p><strong>{row.kind === "stay" ? `${when(row.starts_at)} → ${when(row.ends_at)}` : when(row.starts_at)}</strong></p>
          {row.status === "alternative_proposed" && <p>Suggested: {row.kind === "stay" ? `${when(row.proposed_starts_at)} → ${when(row.proposed_ends_at)}` : when(row.proposed_starts_at)}</p>}
        </div>
        <dl>
          <div><dt>Member</dt><dd>{row.member_name}{row.member_number ? ` · ${row.member_number}` : ""}<br />{row.member_email || "—"}{row.member_phone ? <> · <a href={`tel:${row.member_phone}`}>{row.member_phone}</a></> : ""}</dd></div>
          <div><dt>Property contact</dt><dd>{row.property_phone ? <a href={`tel:${row.property_phone}`}>{row.property_phone}</a> : "No phone"}<br />{row.property_email || "No email"}</dd></div>
          <div><dt>Guests</dt><dd>{row.guest_names.length ? row.guest_names.join(", ") : "None"}</dd></div>
          <div><dt>{row.status === "requested" ? "Reply due" : "Requested"}</dt><dd>{row.status === "requested" ? when(row.response_due_at) : when(row.created_at)}</dd></div>
          {row.note && <div className="wide"><dt>Member&apos;s note</dt><dd>{row.note}</dd></div>}
          {row.property_note && <div className="wide"><dt>Property note</dt><dd>{row.property_note}</dd></div>}
          {(row.decline_reason || row.cancellation_reason) && <div className="wide"><dt>Reason</dt><dd>{row.decline_reason || row.cancellation_reason}{row.cancelled_by ? ` (cancelled by ${row.cancelled_by === "club" ? "One Club" : "member"})` : ""}</dd></div>}
        </dl>
        <div className="refund-actions-next">
          {row.status === "requested" && <button className="button button-primary" type="button" disabled={pending} onClick={() => { setReplyAction("confirm"); setReplyTarget(row); }}>Record property reply</button>}
          {(row.status === "requested" || row.status === "confirmed") && row.property_email && <button className="button button-secondary" type="button" disabled={pending} onClick={() => resend(row)}>Resend link</button>}
          {["requested", "alternative_proposed", "confirmed"].includes(row.status) && <button className="button button-danger" type="button" disabled={pending} onClick={() => { setCancelReason(""); setCancelTarget(row); }}>Cancel</button>}
        </div>
      </article>)}
    </div>

    {replyTarget && <dialog open className="confirmation-dialog concierge-reply-dialog-next" onCancel={(event) => { event.preventDefault(); setReplyTarget(null); }}>
      <form className="confirmation-dialog-panel property-response-form-next" onSubmit={(event) => { event.preventDefault(); void recordReply(event.currentTarget); }}>
        <p className="eyebrow compact">RECORD PROPERTY REPLY</p>
        <h2>{replyTarget.reference} · {replyTarget.property_name}</h2>
        <div className="refund-view-next" role="group" aria-label="Property reply">
          {(["confirm", "propose", "decline"] as ReservationResponse[]).map((action) => <button type="button" key={action} aria-pressed={replyAction === action} onClick={() => setReplyAction(action)}>{action === "confirm" ? "Confirmed" : action === "propose" ? "Suggested another time" : "Declined"}</button>)}
        </div>
        {replyAction === "propose" && <>
          <label>{replyTarget.kind === "stay" ? "Suggested check-in" : "Suggested date and time"}<input name="proposed_start" type="datetime-local" required /></label>
          {replyTarget.kind === "stay" && <label>Suggested check-out<input name="proposed_end" type="datetime-local" required /></label>}
        </>}
        {replyAction === "decline" && <label>Reason (shared with the member)<input name="reason" minLength={3} maxLength={300} required /></label>}
        <label>Note to the member (optional)<textarea name="note" maxLength={500} /></label>
        <div className="inline-actions-next">
          <button className="button button-primary" type="submit" disabled={pending}>{pending ? "Saving…" : "Save and email member"}</button>
          <button className="button button-secondary" type="button" onClick={() => setReplyTarget(null)}>Go back</button>
        </div>
      </form>
    </dialog>}

    <ConfirmationDialog open={Boolean(cancelTarget)} title={`Cancel ${cancelTarget?.reference || "this reservation"}?`} confirmLabel="Cancel reservation" cancelLabel="Keep reservation" pendingLabel="Cancelling…" pending={pending} onClose={() => setCancelTarget(null)} onConfirm={() => void cancel()}>
      <p>The member and {cancelTarget?.property_name} will both be emailed.</p>
      <label className="event-cancel-field-next">Reason (shared with the member)<textarea value={cancelReason} onChange={(change) => setCancelReason(change.target.value)} minLength={3} maxLength={300} required /></label>
    </ConfirmationDialog>
  </div>;
}
