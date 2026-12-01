"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { createClient } from "@/lib/supabase/client";
import { callRazorpayService } from "@/lib/payments/razorpay";
import { useToast } from "@/components/ui/toast-provider";
import type { AdminRefund } from "@/types/database";

const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
const friendly = (value: string | null) => String(value || "requested").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const completed = (refund: AdminRefund) => refund.refund_status === "processed";
const processing = (refund: AdminRefund) => refund.refund_status === "processing";
// Only refunds not yet requested, or whose request failed, can be issued (again).
const actionable = (refund: AdminRefund) => refund.refund_status === "requested" || refund.refund_status === "failed";
const byClub = (refund: AdminRefund) => refund.event_cancelled && refund.cancelled_by === "club";
const cancelledByLabel = (refund: AdminRefund) => refund.cancelled_by === "club" ? "Cancelled by One Club" : refund.cancelled_by === "system" ? "Paid after booking closed" : "Cancelled by member";
const time = (value: string | null) => value ? new Date(value).getTime() : 0;
const total = (rows: AdminRefund[]) => rows.reduce((sum, refund) => sum + refund.amount_paise, 0);

type View = "outstanding" | "completed";
type Scope = "all" | "individual" | "club";
type RefundGroup = { eventId: string; title: string; club: boolean; refunds: AdminRefund[]; issuable: AdminRefund[] };

const SYNC_INTERVAL_MS = 15000;

export function RefundsWorkspace({ initialRefunds, initialError }: { initialRefunds: AdminRefund[]; initialError: string }) {
  const [refunds, setRefunds] = useState(initialRefunds);
  const [message, setMessage] = useState(initialError);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [issueTarget, setIssueTarget] = useState<AdminRefund | null>(null);
  const [bulkTarget, setBulkTarget] = useState<RefundGroup | null>(null);
  const [view, setView] = useState<View>("outstanding");
  const [scope, setScope] = useState<Scope>("all");
  const syncing = useRef(false);
  const { notify } = useToast();

  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc("list_refunds_for_admin");
    if (error) throw new Error(error.message);
    setRefunds(data || []);
    return data || [];
  }, []);

  // Oldest first everywhere: rows by cancellation time, groups by their oldest row.
  const groups = useMemo(() => {
    const rows = refunds
      .filter((refund) => (view === "completed" ? completed(refund) : !completed(refund)))
      .filter((refund) => scope === "all" || (scope === "club" ? byClub(refund) : !byClub(refund)))
      .sort((a, b) => time(a.cancelled_at) - time(b.cancelled_at));
    const byEvent = new Map<string, RefundGroup>();
    for (const refund of rows) {
      const group = byEvent.get(refund.event_id) || { eventId: refund.event_id, title: refund.event_title, club: byClub(refund), refunds: [], issuable: [] };
      group.refunds.push(refund);
      if (actionable(refund)) group.issuable.push(refund);
      byEvent.set(refund.event_id, group);
    }
    return [...byEvent.values()];
  }, [refunds, view, scope]);

  const outstandingCount = refunds.filter((refund) => !completed(refund)).length;
  const completedCount = refunds.length - outstandingCount;
  const processingIds = refunds.filter(processing).map((refund) => refund.booking_id).join(",");

  // While any refund is processing, ask Razorpay for its status every 15 seconds.
  // (A scheduled job does the same every 5 minutes when nobody has this page open.)
  useEffect(() => {
    if (!processingIds) return;
    const timer = window.setInterval(async () => {
      if (syncing.current || document.hidden) return;
      syncing.current = true;
      try {
        for (const bookingId of processingIds.split(",")) await callRazorpayService({ action: "refund_reconcile", booking_id: bookingId }).catch(() => undefined);
        const latest = await load();
        const done = latest.filter((refund) => processingIds.includes(refund.booking_id) && refund.refund_status !== "processing");
        for (const refund of done) notify(refund.refund_status === "processed" ? `Refund to ${refund.member_name || refund.member_email} completed.` : `Refund to ${refund.member_name || refund.member_email} failed${refund.failure_reason ? `: ${refund.failure_reason}` : ""}. It can be issued again.`, refund.refund_status === "processed" ? "success" : "error", 8000);
      } catch { /* the next tick retries */ } finally { syncing.current = false; }
    }, SYNC_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [processingIds, load, notify]);

  function resultMessage(status: string, refundId: unknown) {
    if (status === "processed") return { text: `Refund completed. Reference: ${String(refundId || "—")}`, tone: "success" as const };
    if (status === "failed") return { text: "Razorpay reported that the refund failed. It can be issued again.", tone: "error" as const };
    return { text: "Refund requested. Its status will update automatically once Razorpay confirms it.", tone: "info" as const };
  }

  async function run(refund: AdminRefund, action: "refund_issue" | "refund_reconcile") {
    setPendingId(refund.booking_id);
    setMessage(action === "refund_issue" ? "Issuing the full refund securely…" : "Checking Razorpay for an existing refund…");
    try {
      const result = await callRazorpayService({ action, booking_id: refund.booking_id });
      setMessage("");
      if (action === "refund_reconcile" && !result.reconciled) notify("No matching refund was found in Razorpay.", "warning", 8000);
      else { const { text, tone } = resultMessage(String(result.status || "processing"), result.refund_id); notify(text, tone, 8000); }
      await load(); setIssueTarget(null);
    } catch (error) {
      setMessage(""); notify(error instanceof Error ? error.message : "Refund operation failed.", "error");
      await load().catch(() => undefined);
    } finally { setPendingId(null); }
  }

  // Issues each issuable refund for the event in turn; one failure does not stop the rest.
  async function runAll(group: RefundGroup) {
    setPendingId(group.eventId);
    let issued = 0; const failed: string[] = [];
    for (const [index, refund] of group.issuable.entries()) {
      setMessage(`Issuing refund ${index + 1} of ${group.issuable.length}…`);
      try { await callRazorpayService({ action: "refund_issue", booking_id: refund.booking_id }); issued++; }
      catch (error) { failed.push(`${refund.member_name || refund.member_email}: ${error instanceof Error ? error.message : "failed"}`); }
    }
    setMessage(""); setBulkTarget(null);
    if (failed.length) notify(`${issued} of ${group.issuable.length} refunds requested. Not requested — ${failed.join("; ")}`, "warning", 12000);
    else notify(`All ${issued} refunds for ${group.title} have been requested. Their status will update automatically.`, "success", 8000);
    try { await load(); } catch (error) { notify(error instanceof Error ? error.message : "Refunds could not be reloaded.", "error"); }
    setPendingId(null);
  }

  const busy = Boolean(pendingId);
  const scopes: { value: Scope; label: string }[] = [{ value: "all", label: "All" }, { value: "individual", label: "Individual refunds" }, { value: "club", label: "Events cancelled by One Club" }];
  return (
    <div className="staff-workspace">
      <div className="staff-toolbar">
        <div className="refund-view-next" role="group" aria-label="Refund view">
          <button type="button" aria-pressed={view === "outstanding"} onClick={() => setView("outstanding")}>Outstanding<span>{outstandingCount}</span></button>
          <button type="button" aria-pressed={view === "completed"} onClick={() => setView("completed")}>Completed refunds<span>{completedCount}</span></button>
        </div>
        <button className="button button-secondary" type="button" onClick={() => load().catch((error) => { setMessage(""); notify(error.message, "error"); })}>Refresh</button>
      </div>
      <div className="refund-view-next refund-scope-next" role="group" aria-label="Refund type">
        {scopes.map(({ value, label }) => <button type="button" key={value} aria-pressed={scope === value} onClick={() => setScope(value)}>{label}</button>)}
      </div>
      <p className="form-message" aria-live="polite">{message}</p>
      {groups.length === 0 ? <p className="staff-empty">{view === "completed" ? "No completed refunds to show." : "No refunds are waiting."}</p> : groups.map((group) => (
        <section className="refund-group-next" key={group.eventId}>
          <header className="refund-group-head-next">
            <div>
              <p className="eyebrow compact">{group.club ? "Event cancelled by One Club" : "Individual cancellations"}</p>
              <h2>{group.title}</h2>
              <p>{view === "completed" ? `${group.refunds.length} completed · ${money(total(group.refunds))}` : `${group.refunds.length} outstanding · ${money(total(group.refunds))}`}</p>
            </div>
            {view === "outstanding" && group.issuable.length > 1 && <button className="button button-danger" type="button" disabled={busy} onClick={() => setBulkTarget(group)}>Issue all {group.issuable.length} refunds</button>}
          </header>
          <div className="refund-list-next">
            {group.refunds.map((refund) => (
              <article className="refund-card-next" key={refund.booking_id}>
                <div><p className="eyebrow compact">{friendly(refund.refund_status)} · {cancelledByLabel(refund)}</p><h2>{refund.member_name || refund.member_email}</h2><p>{refund.member_email} · {refund.member_number || "No member ID"}</p>{refund.refund_status === "failed" && refund.failure_reason && <p className="refund-failure-next">{refund.failure_reason}</p>}</div>
                <dl>
                  <div><dt>Amount</dt><dd>{money(refund.amount_paise)}</dd></div>
                  <div><dt>Payment ID</dt><dd>{refund.razorpay_payment_id}</dd></div>
                  <div><dt>Refund ID</dt><dd>{refund.razorpay_refund_id || "Not recorded"}</dd></div>
                  <div><dt>Cancelled</dt><dd>{refund.cancelled_at ? new Date(refund.cancelled_at).toLocaleString("en-IN") : "—"}</dd></div>
                </dl>
                <div className="refund-actions-next">
                  {completed(refund) ? <span className="staff-status staff-status-approved">Refund complete</span>
                    : processing(refund) ? <button className="button button-secondary" type="button" disabled>Refund processing…</button>
                    : <><button className="button button-secondary" type="button" disabled={busy} onClick={() => run(refund, "refund_reconcile")}>Reconcile</button><button className="button button-danger" type="button" disabled={busy} onClick={() => setIssueTarget(refund)}>{refund.refund_status === "failed" ? "Retry refund" : "Issue full refund"}</button></>}
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
      <p className="staff-security-note">Refunds are irreversible. Confirm the member, event, payment ID and amount before issuing one. Processing refunds are checked with Razorpay automatically. Use Reconcile only for a refund created directly in the Razorpay dashboard.</p>
      <ConfirmationDialog open={Boolean(issueTarget)} title="Issue this full refund?" confirmLabel={`Refund ${issueTarget ? money(issueTarget.amount_paise) : ""}`} cancelLabel="Keep payment" pendingLabel="Issuing refund…" pending={busy} onClose={() => setIssueTarget(null)} onConfirm={() => issueTarget && run(issueTarget, "refund_issue")}>
        <p>You are about to refund <strong>{issueTarget ? money(issueTarget.amount_paise) : ""}</strong> to {issueTarget?.member_name || issueTarget?.member_email} for “{issueTarget?.event_title}”.</p><p>This financial action is irreversible and will be recorded in the audit trail.</p>
      </ConfirmationDialog>
      <ConfirmationDialog open={Boolean(bulkTarget)} title={`Issue all refunds for ${bulkTarget?.title || "this event"}?`} confirmLabel={`Refund ${bulkTarget ? money(total(bulkTarget.issuable)) : ""}`} cancelLabel="Go back" pendingLabel="Issuing refunds…" pending={busy} onClose={() => setBulkTarget(null)} onConfirm={() => bulkTarget && void runAll(bulkTarget)}>
        <p>You are about to issue <strong>{bulkTarget?.issuable.length}</strong> full refunds totalling <strong>{bulkTarget ? money(total(bulkTarget.issuable)) : ""}</strong>, one after another.</p><p>Refunds are irreversible and each is recorded in the audit trail. If any fail, the rest still go ahead and the failures are listed.</p>
      </ConfirmationDialog>
    </div>
  );
}
