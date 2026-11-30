"use client";

import { useMemo, useState } from "react";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { createClient } from "@/lib/supabase/client";
import { callRazorpayService } from "@/lib/payments/razorpay";
import { useToast } from "@/components/ui/toast-provider";
import type { AdminRefund } from "@/types/database";

const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
const friendly = (value: string | null) => String(value || "requested").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const outstanding = (refund: AdminRefund) => refund.refund_status !== "processed";
const cancelledByLabel = (refund: AdminRefund) => refund.cancelled_by === "club" ? "Cancelled by One Club" : refund.cancelled_by === "system" ? "Paid after booking closed" : "Cancelled by member";

type RefundGroup = { eventId: string; title: string; eventCancelled: boolean; refunds: AdminRefund[]; pending: AdminRefund[] };

export function RefundsWorkspace({ initialRefunds, initialError }: { initialRefunds: AdminRefund[]; initialError: string }) {
  const [refunds, setRefunds] = useState(initialRefunds);
  const [message, setMessage] = useState(initialError || `${initialRefunds.filter(outstanding).length} refunds require attention.`);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [issueTarget, setIssueTarget] = useState<AdminRefund | null>(null);
  const [bulkTarget, setBulkTarget] = useState<RefundGroup | null>(null);
  const { notify } = useToast();

  // One group per event; events with outstanding refunds first, then most recent activity.
  const groups = useMemo(() => {
    const byEvent = new Map<string, RefundGroup>();
    for (const refund of refunds) {
      const group = byEvent.get(refund.event_id) || { eventId: refund.event_id, title: refund.event_title, eventCancelled: refund.event_cancelled, refunds: [], pending: [] };
      group.refunds.push(refund);
      if (outstanding(refund)) group.pending.push(refund);
      byEvent.set(refund.event_id, group);
    }
    return [...byEvent.values()].sort((a, b) => Number(b.pending.length > 0) - Number(a.pending.length > 0));
  }, [refunds]);

  async function load() {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("list_refunds_for_admin");
    if (error) throw new Error(error.message);
    setRefunds(data || []);
  }

  async function run(refund: AdminRefund, action: "refund_issue" | "refund_reconcile") {
    setPendingId(refund.booking_id);
    setMessage(action === "refund_issue" ? "Issuing the full refund securely…" : "Checking Razorpay for an existing refund…");
    try {
      const result = await callRazorpayService({ action, booking_id: refund.booking_id });
      const resultMessage = action === "refund_reconcile" && !result.reconciled ? "No matching full refund was found in Razorpay." : `Refund ${friendly(String(result.status || "pending"))}. Reference: ${String(result.refund_id || "pending")}`;
      setMessage(""); notify(resultMessage, result.reconciled || action === "refund_issue" ? "success" : "warning", 8000);
      await load(); setIssueTarget(null);
    } catch (error) {
      setMessage(""); notify(error instanceof Error ? error.message : "Refund operation failed.", "error");
    } finally { setPendingId(null); }
  }

  // Issues each outstanding refund for the event in turn; one failure does not stop the rest.
  async function runAll(group: RefundGroup) {
    setPendingId(group.eventId);
    let issued = 0; const failed: string[] = [];
    for (const [index, refund] of group.pending.entries()) {
      setMessage(`Issuing refund ${index + 1} of ${group.pending.length}…`);
      try { await callRazorpayService({ action: "refund_issue", booking_id: refund.booking_id }); issued++; }
      catch (error) { failed.push(`${refund.member_name || refund.member_email}: ${error instanceof Error ? error.message : "failed"}`); }
    }
    setMessage(""); setBulkTarget(null);
    if (failed.length) notify(`${issued} of ${group.pending.length} refunds issued. Not issued — ${failed.join("; ")}`, "warning", 12000);
    else notify(`All ${issued} refunds for ${group.title} have been issued.`, "success", 8000);
    try { await load(); } catch (error) { notify(error instanceof Error ? error.message : "Refunds could not be reloaded.", "error"); }
    setPendingId(null);
  }

  const busy = Boolean(pendingId);
  return (
    <div className="staff-workspace">
      <div className="staff-toolbar"><div><strong>Refund queue</strong><p>Processed refunds remain visible for verification and audit history.</p></div><button className="button button-secondary" type="button" onClick={() => load().catch((error) => { setMessage(""); notify(error.message, "error"); })}>Refresh</button></div>
      <p className="form-message" aria-live="polite">{message}</p>
      {groups.length === 0 ? <p className="staff-empty">No cancelled paid bookings require a refund.</p> : groups.map((group) => (
        <section className="refund-group-next" key={group.eventId}>
          <header className="refund-group-head-next">
            <div>
              <p className="eyebrow compact">{group.eventCancelled ? "Event cancelled by One Club" : "Individual cancellations"}</p>
              <h2>{group.title}</h2>
              <p>{group.pending.length ? `${group.pending.length} outstanding · ${money(group.pending.reduce((sum, refund) => sum + refund.amount_paise, 0))}` : "All refunds complete"}</p>
            </div>
            {group.pending.length > 1 && <button className="button button-danger" type="button" disabled={busy} onClick={() => setBulkTarget(group)}>Issue all {group.pending.length} refunds</button>}
          </header>
          <div className="refund-list-next">
            {group.refunds.map((refund) => (
              <article className="refund-card-next" key={refund.booking_id}>
                <div><p className="eyebrow compact">{friendly(refund.refund_status)} · {cancelledByLabel(refund)}</p><h2>{refund.member_name || refund.member_email}</h2><p>{refund.member_email} · {refund.member_number || "No member ID"}</p></div>
                <dl>
                  <div><dt>Amount</dt><dd>{money(refund.amount_paise)}</dd></div>
                  <div><dt>Payment ID</dt><dd>{refund.razorpay_payment_id}</dd></div>
                  <div><dt>Refund ID</dt><dd>{refund.razorpay_refund_id || "Not recorded"}</dd></div>
                  <div><dt>Cancelled</dt><dd>{refund.cancelled_at ? new Date(refund.cancelled_at).toLocaleString("en-IN") : "—"}</dd></div>
                </dl>
                <div className="refund-actions-next">
                  {outstanding(refund) ? <><button className="button button-secondary" type="button" disabled={busy} onClick={() => run(refund, "refund_reconcile")}>Reconcile</button><button className="button button-danger" type="button" disabled={busy} onClick={() => setIssueTarget(refund)}>Issue full refund</button></> : <span className="staff-status staff-status-approved">Refund complete</span>}
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
      <p className="staff-security-note">Refunds are irreversible. Confirm the member, event, payment ID and amount before issuing one.</p>
      <ConfirmationDialog open={Boolean(issueTarget)} title="Issue this full refund?" confirmLabel={`Refund ${issueTarget ? money(issueTarget.amount_paise) : ""}`} cancelLabel="Keep payment" pendingLabel="Issuing refund…" pending={busy} onClose={() => setIssueTarget(null)} onConfirm={() => issueTarget && run(issueTarget, "refund_issue")}>
        <p>You are about to refund <strong>{issueTarget ? money(issueTarget.amount_paise) : ""}</strong> to {issueTarget?.member_name || issueTarget?.member_email} for “{issueTarget?.event_title}”.</p><p>This financial action is irreversible and will be recorded in the audit trail.</p>
      </ConfirmationDialog>
      <ConfirmationDialog open={Boolean(bulkTarget)} title={`Issue all refunds for ${bulkTarget?.title || "this event"}?`} confirmLabel={`Refund ${bulkTarget ? money(bulkTarget.pending.reduce((sum, refund) => sum + refund.amount_paise, 0)) : ""}`} cancelLabel="Go back" pendingLabel="Issuing refunds…" pending={busy} onClose={() => setBulkTarget(null)} onConfirm={() => bulkTarget && void runAll(bulkTarget)}>
        <p>You are about to issue <strong>{bulkTarget?.pending.length}</strong> full refunds totalling <strong>{bulkTarget ? money(bulkTarget.pending.reduce((sum, refund) => sum + refund.amount_paise, 0)) : ""}</strong>, one after another.</p><p>Refunds are irreversible and each is recorded in the audit trail. If any fail, the rest still go ahead and the failures are listed.</p>
      </ConfirmationDialog>
    </div>
  );
}
