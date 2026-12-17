"use client";

import { useEffect, useMemo, useState } from "react";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { useToast } from "@/components/ui/toast-provider";
import { createClient } from "@/lib/supabase/client";
import type { AttendanceOutcome, ConciergeReservation, ReservationFlag, ReservationResponse } from "@/types/database";

const when = (value: string | null) => value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value)) : "—";
const label = (value: string) => value.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
const time = (value: string | null) => value ? new Date(value).getTime() : 0;

type View = "attention" | "member" | "confirmed" | "closed" | "flags";
const views: { value: View; label: string; statuses: ConciergeReservation["status"][] }[] = [
  { value: "attention", label: "Awaiting property", statuses: ["requested"] },
  { value: "member", label: "Awaiting member", statuses: ["alternative_proposed"] },
  { value: "confirmed", label: "Confirmed", statuses: ["confirmed"] },
  { value: "closed", label: "Closed", statuses: ["declined", "cancelled", "expired", "completed", "attended", "no_show"] },
  { value: "flags", label: "Flags", statuses: [] },
];
const flagLabel: Record<ReservationFlag["type"], string> = { paused: "Reservation access paused", strike: "Strike on record", attendance_unconfirmed: "Attendance not confirmed", late_cancellations: "Late cancellations", repeated_guest: "Repeated guest name" };
const attendanceLabel = (row: ConciergeReservation) => row.status === "attended" ? "Attended" : row.misuse_reported ? "Not the member (misuse)" : "Did not arrive";
const canMarkAttendance = (row: ConciergeReservation) => ["confirmed", "completed", "attended", "no_show"].includes(row.status) && Date.now() >= time(row.starts_at) - 10 * 60 * 1000;

export function ConciergeReservationsWorkspace({ initialReservations, initialError }: { initialReservations: ConciergeReservation[]; initialError: string }) {
  const { notify } = useToast();
  const [rows, setRows] = useState(initialReservations);
  const [view, setView] = useState<View>("attention");
  const [pending, setPending] = useState(false);
  const [replyTarget, setReplyTarget] = useState<ConciergeReservation | null>(null);
  const [replyAction, setReplyAction] = useState<ReservationResponse>("confirm");
  const [cancelTarget, setCancelTarget] = useState<ConciergeReservation | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [flags, setFlags] = useState<ReservationFlag[] | null>(null);
  const [attendanceTarget, setAttendanceTarget] = useState<ConciergeReservation | null>(null);
  const [attendanceOutcome, setAttendanceOutcome] = useState<AttendanceOutcome>("attended");
  const [attendanceNote, setAttendanceNote] = useState("");
  const [waiveTarget, setWaiveTarget] = useState<ConciergeReservation | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<ReservationFlag | null>(null);
  const [reasonText, setReasonText] = useState("");

  useEffect(() => { if (initialError) notify(initialError, "error"); }, [initialError, notify]);

  async function load(success?: string) {
    const { data, error } = await createClient().rpc("list_property_reservations_for_concierge");
    if (error) throw new Error(error.message);
    setRows(data || []);
    if (success) notify(success, "success");
  }

  async function loadFlags() {
    const { data, error } = await createClient().rpc("list_reservation_flags");
    if (error) { notify(error.message, "error"); return; }
    setFlags(data || []);
  }
  function selectView(value: View) { setView(value); if (value === "flags") void loadFlags(); }

  async function saveAttendance() {
    if (!attendanceTarget) return;
    if (attendanceOutcome === "misuse" && attendanceNote.trim().length < 3) { notify("Describe briefly what happened.", "error"); return; }
    setPending(true);
    try {
      const { error } = await createClient().rpc("concierge_mark_reservation_attendance", { p_id: attendanceTarget.id, p_outcome: attendanceOutcome, p_note: attendanceNote.trim() || null });
      if (error) throw new Error(error.message);
      const reference = attendanceTarget.reference;
      setAttendanceTarget(null); setAttendanceNote("");
      await load(`${reference}: attendance recorded.${attendanceOutcome === "attended" ? "" : " The member has been emailed about the strike."}`);
    } catch (error) { notify(error instanceof Error ? error.message : "Attendance could not be recorded.", "error"); }
    finally { setPending(false); }
  }

  async function waiveStrike() {
    if (!waiveTarget) return;
    setPending(true);
    try {
      const { error } = await createClient().rpc("concierge_waive_reservation_strike", { p_id: waiveTarget.id, p_reason: reasonText.trim() });
      if (error) throw new Error(error.message);
      const reference = waiveTarget.reference;
      setWaiveTarget(null); setReasonText("");
      await load(`${reference}: strike waived. It no longer counts towards a pause; restore access separately if the member is paused.`);
    } catch (error) { notify(error instanceof Error ? error.message : "The strike could not be waived.", "error"); }
    finally { setPending(false); }
  }

  async function restoreAccess() {
    if (!restoreTarget?.member_id) return;
    setPending(true);
    try {
      const { error } = await createClient().rpc("concierge_restore_reservation_access", { p_member_id: restoreTarget.member_id, p_reason: reasonText.trim() });
      if (error) throw new Error(error.message);
      const name = restoreTarget.member_name;
      setRestoreTarget(null); setReasonText("");
      await Promise.all([load(`Reservation access restored for ${name}. Their earlier strikes no longer count, and they have been emailed.`), loadFlags()]);
    } catch (error) { notify(error instanceof Error ? error.message : "Access could not be restored.", "error"); }
    finally { setPending(false); }
  }

  // Overdue first, then the soonest visit; closed ones most recent first.
  const visible = useMemo(() => {
    const statuses = views.find((item) => item.value === view)!.statuses;
    const list = rows.filter((row) => statuses.includes(row.status));
    return view === "closed" ? list.sort((a, b) => time(b.starts_at) - time(a.starts_at))
      : list.sort((a, b) => Number(b.overdue) - Number(a.overdue) || time(a.starts_at) - time(b.starts_at));
  }, [rows, view]);
  const count = (value: View) => value === "flags" ? (flags?.length ?? 0) : rows.filter((row) => views.find((item) => item.value === value)!.statuses.includes(row.status)).length;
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
        {views.map((item) => <button type="button" key={item.value} aria-pressed={view === item.value} onClick={() => selectView(item.value)}>{item.label}{(item.value !== "flags" || flags) && <span>{count(item.value)}</span>}</button>)}
      </div>
      <button className="button button-secondary" type="button" onClick={() => { load().catch((error) => notify(error.message, "error")); if (view === "flags") void loadFlags(); }}>Refresh</button>
    </div>
    {overdue > 0 && <p className="concierge-overdue-next">{overdue} {overdue === 1 ? "request is" : "requests are"} past the response deadline. Call the property and record their reply.</p>}
    {view === "flags" ? <div className="refund-list-next">
      <p className="staff-security-note">Flags are for review only; nothing here happens automatically except the pause after two strikes.</p>
      {flags === null ? <p className="staff-empty">Loading flags…</p> : flags.length === 0 ? <p className="staff-empty">No flags.</p> : flags.map((flag, index) => <article className={`concierge-flag-next type-${flag.type}`} key={`${flag.type}-${flag.member_id || index}`}>
        <div><p className="eyebrow compact">{flagLabel[flag.type]}{flag.since ? ` · since ${when(flag.since)}` : ""}</p>{flag.member_name && <h2>{flag.member_name}{flag.member_number ? ` · ${flag.member_number}` : ""}</h2>}<p>{flag.detail}</p></div>
        {flag.type === "paused" && <button className="button button-primary" type="button" disabled={pending} onClick={() => { setReasonText(""); setRestoreTarget(flag); }}>Restore access</button>}
      </article>)}
    </div> : <div className="refund-list-next">
      {visible.length === 0 ? <p className="staff-empty">Nothing here.</p> : visible.map((row) => <article className={`concierge-card-next${row.overdue ? " overdue" : ""}`} key={row.id}>
        <div>
          <p className="eyebrow compact">{row.reference} · {label(row.status)}{row.overdue ? " · OVERDUE" : ""}{row.responded_via === "concierge" ? " · via concierge" : ""}</p>
          <h2>{row.property_name}</h2>
          <p>{row.partner_name} · {row.kind === "stay" ? `Stay, ${row.rooms} ${row.rooms === 1 ? "room" : "rooms"}` : row.service || "Visit"}</p>
          <p><strong>{row.kind === "stay" ? `${when(row.starts_at)} → ${when(row.ends_at)}` : when(row.starts_at)}</strong></p>
          {row.status === "completed" && row.attendance_marked_via === "auto" && <p className="concierge-attendance-next unconfirmed">Attendance not confirmed · the property recorded nothing in time (no strike). Record it below if you can confirm.</p>}
          {(row.status === "attended" || row.status === "no_show") && <p className={`concierge-attendance-next ${row.status}`}>{attendanceLabel(row)}{row.attendance_marked_via ? ` · ${row.attendance_marked_via === "auto" ? "marked automatically (nothing recorded in time)" : `recorded by ${row.attendance_marked_via === "link" ? "the property" : "concierge"}`}` : ""}{row.strike_waived ? " · strike waived" : ""}</p>}
          {row.attendance_note && <p>Note: {row.attendance_note}</p>}
          {row.status === "alternative_proposed" && <p>Suggested: {row.kind === "stay" ? `${when(row.proposed_starts_at)} → ${when(row.proposed_ends_at)}` : when(row.proposed_starts_at)}</p>}
        </div>
        <dl>
          <div><dt>Member</dt><dd>{row.member_name}{row.member_number ? ` · ${row.member_number}` : ""}{row.member_paused ? <span className="concierge-badge-next">Paused</span> : row.member_strikes ? <span className="concierge-badge-next">{row.member_strikes} strike</span> : null}<br />{row.member_email || "—"}{row.member_phone ? <> · <a href={`tel:${row.member_phone}`}>{row.member_phone}</a></> : ""}</dd></div>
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
          {canMarkAttendance(row) && <button className="button button-secondary" type="button" disabled={pending} onClick={() => { setAttendanceOutcome(row.status === "no_show" ? (row.misuse_reported ? "misuse" : "no_show") : "attended"); setAttendanceNote(row.attendance_note || ""); setAttendanceTarget(row); }}>{row.status === "attended" || row.status === "no_show" ? "Correct attendance" : "Record attendance"}</button>}
          {(row.status === "no_show") && !row.strike_waived && <button className="button button-secondary" type="button" disabled={pending} onClick={() => { setReasonText(""); setWaiveTarget(row); }}>Waive strike</button>}
          {["requested", "alternative_proposed", "confirmed"].includes(row.status) && <button className="button button-danger" type="button" disabled={pending} onClick={() => { setCancelReason(""); setCancelTarget(row); }}>Cancel</button>}
        </div>
      </article>)}
    </div>}

    {attendanceTarget && <dialog open className="confirmation-dialog concierge-reply-dialog-next" onCancel={(event) => { event.preventDefault(); setAttendanceTarget(null); }}>
      <form className="confirmation-dialog-panel property-response-form-next" onSubmit={(event) => { event.preventDefault(); void saveAttendance(); }}>
        <p className="eyebrow compact">RECORD ATTENDANCE</p>
        <h2>{attendanceTarget.reference} · {attendanceTarget.member_name}</h2>
        <div className="refund-view-next" role="group" aria-label="Attendance">
          {(["attended", "no_show", "misuse"] as AttendanceOutcome[]).map((outcome) => <button type="button" key={outcome} aria-pressed={attendanceOutcome === outcome} onClick={() => setAttendanceOutcome(outcome)}>{outcome === "attended" ? "Attended" : outcome === "no_show" ? "Did not arrive" : "Not the member"}</button>)}
        </div>
        {attendanceOutcome !== "attended" && <p className="concierge-overdue-next">This counts as a strike. Two strikes in 180 days pause the member&apos;s reservation access, and the member is emailed.</p>}
        <label>{attendanceOutcome === "misuse" ? "What happened (required)" : "Note (optional)"}<textarea value={attendanceNote} onChange={(change) => setAttendanceNote(change.target.value)} maxLength={500} /></label>
        <div className="inline-actions-next">
          <button className="button button-primary" type="submit" disabled={pending}>{pending ? "Saving…" : "Save attendance"}</button>
          <button className="button button-secondary" type="button" onClick={() => setAttendanceTarget(null)}>Go back</button>
        </div>
      </form>
    </dialog>}

    <ConfirmationDialog open={Boolean(waiveTarget)} title={`Waive the strike on ${waiveTarget?.reference || "this reservation"}?`} confirmLabel="Waive strike" cancelLabel="Keep strike" pendingLabel="Saving…" pending={pending} onClose={() => setWaiveTarget(null)} onConfirm={() => void waiveStrike()}>
      <p>The missed visit stays on record but no longer counts towards a pause.</p>
      <label className="event-cancel-field-next">Reason (recorded in the audit log)<textarea value={reasonText} onChange={(change) => setReasonText(change.target.value)} minLength={3} maxLength={300} required /></label>
    </ConfirmationDialog>

    <ConfirmationDialog open={Boolean(restoreTarget)} title={`Restore reservation access for ${restoreTarget?.member_name || "this member"}?`} confirmLabel="Restore access" cancelLabel="Keep paused" pendingLabel="Restoring…" pending={pending} onClose={() => setRestoreTarget(null)} onConfirm={() => void restoreAccess()}>
      <p>The member can request reservations again, and the strikes that caused the pause stop counting. They will be emailed.</p>
      <label className="event-cancel-field-next">Reason (recorded in the audit log)<textarea value={reasonText} onChange={(change) => setReasonText(change.target.value)} minLength={3} maxLength={300} required /></label>
    </ConfirmationDialog>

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
