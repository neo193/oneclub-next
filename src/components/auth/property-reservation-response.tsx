"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/toast-provider";
import type { AttendanceOutcome, PropertyReservationView, ReservationResponse } from "@/types/database";

const when = (value: string | null) => value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "full", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value)) : "—";
const statusText: Record<PropertyReservationView["status"], string> = {
  requested: "Awaiting your reply", alternative_proposed: "You suggested another time; waiting for the member", confirmed: "Confirmed",
  declined: "Declined", cancelled: "Cancelled", expired: "Expired without a reply", completed: "Visit date passed",
  attended: "Attended", no_show: "Did not attend",
};

// Page a partner property opens from its emailed private link. No sign-in: the
// link's token is the authorisation, checked by the database on every call.
export function PropertyReservationResponse({ token }: { token: string | null }) {
  const { notify } = useToast();
  const [reservation, setReservation] = useState<PropertyReservationView | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "invalid">(token ? "loading" : "invalid");
  const [action, setAction] = useState<ReservationResponse>("confirm");
  const [pending, setPending] = useState(false);

  async function load() {
    if (!token) return;
    const { data, error } = await createClient().rpc("get_property_reservation_by_token", { p_token: token });
    if (error || !data) { setState("invalid"); return; }
    setReservation(data); setState("ready");
  }
  useEffect(() => {
    if (!token) return;
    let active = true;
    createClient().rpc("get_property_reservation_by_token", { p_token: token }).then(({ data, error }) => {
      if (!active) return;
      if (error || !data) setState("invalid");
      else { setReservation(data); setState("ready"); }
    });
    return () => { active = false; };
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !reservation) return;
    const values = new FormData(event.currentTarget);
    const iso = (name: string) => { const value = String(values.get(name) || ""); return value ? new Date(value).toISOString() : null; };
    setPending(true);
    try {
      const { error } = await createClient().rpc("respond_property_reservation_by_token", {
        p_token: token, p_action: action, p_note: String(values.get("note") || "").trim() || null,
        p_reason: action === "decline" ? String(values.get("reason") || "").trim() : null,
        p_proposed_starts_at: action === "propose" ? iso("proposed_start") : null,
        p_proposed_ends_at: action === "propose" && reservation.kind === "stay" ? iso("proposed_end") : null,
      });
      if (error) throw new Error(error.message);
      notify(action === "confirm" ? "Reservation confirmed. The member has been emailed." : action === "propose" ? "Your suggested time has been sent to the member." : "The member has been told you cannot accommodate this request.", "success", 9000);
      await load();
    } catch (error) { notify(error instanceof Error ? error.message : "Your reply could not be saved.", "error"); }
    finally { setPending(false); }
  }

  if (state === "loading") return <section className="contact-form invite-card"><p>Loading reservation…</p></section>;
  if (state === "invalid" || !reservation) return <section className="contact-form invite-card"><div className="form-heading"><span>Link unavailable</span><h3>This link is invalid or has expired.</h3></div><p>Please contact the One Club concierge, who can resend it or take your reply by phone.</p></section>;

  const r = reservation;
  return <section className="contact-form invite-card property-response-next">
    <div className="form-heading"><span>{r.partner_name} · {r.property_name}</span><h3>Reservation {r.reference}</h3></div>
    <div className="invite-fact"><small>Status</small><strong>{statusText[r.status]}</strong></div>
    <div className="invite-fact"><small>Member</small><strong>{r.member_name}{r.member_number ? ` · ${r.member_number}` : ""}</strong></div>
    {!r.member_active && <p className="property-response-warning-next">This membership is no longer active. Please check with the One Club concierge before honouring the reservation.</p>}
    <div className="invite-fact"><small>{r.kind === "stay" ? "Stay" : "Visit"}</small><strong>{r.kind === "stay" ? <>Check-in {when(r.starts_at)}<br />Check-out {when(r.ends_at)}</> : when(r.starts_at)}</strong></div>
    {r.kind === "stay" && <div className="invite-fact"><small>Rooms</small><strong>{r.rooms}</strong></div>}
    {r.service && <div className="invite-fact"><small>Service</small><strong>{r.service}</strong></div>}
    <div className="invite-fact"><small>Guests with the member</small><strong>{r.guests.length ? r.guests.join(", ") : "None"}</strong></div>
    {r.note && <div className="invite-fact"><small>Member&apos;s note</small><strong>{r.note}</strong></div>}
    {r.status === "alternative_proposed" && <div className="invite-fact"><small>Your suggested time</small><strong>{r.kind === "stay" ? `${when(r.proposed_starts_at)} → ${when(r.proposed_ends_at)}` : when(r.proposed_starts_at)}</strong></div>}
    {r.property_note && <div className="invite-fact"><small>Your note to the member</small><strong>{r.property_note}</strong></div>}
    <p className="property-response-rules-next">At arrival, the member must attend in person and show photo ID matching this name, plus their One Club membership card or the digital card in their member portal. Guests are admitted only with the member. Payment is settled directly with you.</p>

    {r.can_respond ? <form className="property-response-form-next" onSubmit={submit}>
      <div className="booking-filters property-response-actions-next" role="group" aria-label="Your reply">
        <button className={`booking-filter ${action === "confirm" ? "active" : ""}`} type="button" onClick={() => setAction("confirm")}>Confirm</button>
        <button className={`booking-filter ${action === "propose" ? "active" : ""}`} type="button" onClick={() => setAction("propose")}>Suggest another time</button>
        <button className={`booking-filter ${action === "decline" ? "active" : ""}`} type="button" onClick={() => setAction("decline")}>Decline</button>
      </div>
      {action === "propose" && <div className="reservation-fields-next">
        <label>{r.kind === "stay" ? "Suggested check-in" : "Suggested date and time"}<input name="proposed_start" type="datetime-local" required /></label>
        {r.kind === "stay" && <label>Suggested check-out<input name="proposed_end" type="datetime-local" required /></label>}
      </div>}
      {action === "decline" && <label>Reason (shared with the member)<input name="reason" minLength={3} maxLength={300} required placeholder="e.g. Fully booked on these dates" /></label>}
      <label>{action === "decline" ? "Anything else (optional)" : "Note to the member (optional)"}<textarea name="note" maxLength={500} placeholder={action === "confirm" ? "e.g. Room held under the member's name; pay at the front desk" : ""} /></label>
      <button className={`button ${action === "decline" ? "button-danger" : "button-primary"}`} type="submit" disabled={pending}>{pending ? "Sending…" : action === "confirm" ? "Confirm reservation" : action === "propose" ? "Send suggested time" : "Decline request"}</button>
    </form> : r.can_mark_attendance ? <>
      {r.attendance_auto && <p className="property-response-warning-next">Nothing was recorded by {when(r.attendance_deadline)}, so this was marked automatically as &ldquo;did not arrive&rdquo;. If the member did come, please correct it below.</p>}
      <AttendanceForm token={token!} canMarkNoShow={r.can_mark_no_show} reservationTime={r.starts_at} onDone={load} />
    </> : <p className="property-response-done-next">
      {r.status === "attended" ? "Attendance recorded: the member attended." : r.status === "no_show" ? `Attendance recorded: ${r.misuse_reported ? "the member was not present / someone else came" : "the member did not arrive"}.${r.attendance_note ? ` Note: ${r.attendance_note}` : ""}`
        : r.status === "confirmed" ? `Attendance can be recorded here from ${when(r.attendance_from)}. If nothing is recorded by ${when(r.attendance_deadline)}, the reservation is marked as "did not arrive" automatically.` : "No action is needed on this page."} If anything changes, please contact the One Club concierge.</p>}
  </section>;
}

// After arrival time: record whether the member came. "Not the member" covers anyone else
// arriving with the reservation, or guests turning up without the member.
function AttendanceForm({ token, canMarkNoShow, reservationTime, onDone }: { token: string; canMarkNoShow: boolean; reservationTime: string; onDone: () => Promise<void> }) {
  const { notify } = useToast();
  const [outcome, setOutcome] = useState<AttendanceOutcome>("attended");
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const note = String(new FormData(event.currentTarget).get("note") || "").trim();
    setPending(true);
    try {
      const { error } = await createClient().rpc("mark_reservation_attendance_by_token", { p_token: token, p_outcome: outcome, p_note: note || null });
      if (error) throw new Error(error.message);
      notify(outcome === "attended" ? "Thank you. Attendance recorded." : "Thank you. This has been recorded and the One Club concierge informed.", "success", 8000);
      await onDone();
    } catch (error) { notify(error instanceof Error ? error.message : "Attendance could not be recorded.", "error"); }
    finally { setPending(false); }
  }
  return <form className="property-response-form-next" onSubmit={submit}>
    <h4 className="verify-subhead-next">Did the member attend?</h4>
    <div className="booking-filters property-response-actions-next" role="group" aria-label="Attendance">
      <button className={`booking-filter ${outcome === "attended" ? "active" : ""}`} type="button" onClick={() => setOutcome("attended")}>Attended</button>
      <button className={`booking-filter ${outcome === "no_show" ? "active" : ""}`} type="button" disabled={!canMarkNoShow} title={canMarkNoShow ? undefined : "Available from the reservation time"} onClick={() => setOutcome("no_show")}>Did not arrive</button>
      <button className={`booking-filter ${outcome === "misuse" ? "active" : ""}`} type="button" onClick={() => setOutcome("misuse")}>Not the member</button>
    </div>
    {!canMarkNoShow && <p className="property-response-done-next">&ldquo;Did not arrive&rdquo; becomes available at {when(reservationTime)}.</p>}
    {outcome === "misuse" && <p className="property-response-warning-next">Use this if someone other than the member used the reservation, or guests arrived without the member.</p>}
    <label>{outcome === "misuse" ? "What happened (required)" : "Note (optional)"}<textarea name="note" maxLength={500} required={outcome === "misuse"} minLength={outcome === "misuse" ? 3 : undefined} /></label>
    <button className="button button-primary" type="submit" disabled={pending}>{pending ? "Saving…" : "Record attendance"}</button>
  </form>;
}
