"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { useToast } from "@/components/ui/toast-provider";
import type { StaffEnquiry } from "@/types/database";

// Enquiry views, in order of urgency. "Open" needs a decision; the page opens on the first view that has anything in it.
const GROUPS = [
  { value: "open", label: "Open", statuses: ["new", "contacted"], empty: "No open enquiries need attention." },
  { value: "approved", label: "Approved", statuses: ["approved"], empty: "No approved enquiries." },
  { value: "rejected", label: "Rejected", statuses: ["rejected"], empty: "No rejected enquiries." },
  { value: "archived", label: "Archived", statuses: ["archived"], empty: "No archived enquiries." },
] as const;
type Group = (typeof GROUPS)[number]["value"];
const PAGE_SIZE = 10;
const inGroup = (group: Group, status: string) => (GROUPS.find((option) => option.value === group)?.statuses as readonly string[]).includes(status);
const firstNonEmpty = (rows: StaffEnquiry[]): Group => GROUPS.find((option) => rows.some((row) => inGroup(option.value, row.status)))?.value ?? "open";

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function InvitationsWorkspace({
  initialEnquiries,
  initialError,
}: {
  initialEnquiries: StaffEnquiry[];
  initialError: string;
}) {
  const [enquiries, setEnquiries] = useState(initialEnquiries);
  const [message, setMessage] = useState(initialError);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [invitationLinks, setInvitationLinks] = useState<Record<string, string>>({});
  const [menuId, setMenuId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<StaffEnquiry | null>(null);
  const [group, setGroup] = useState<Group>(() => firstNonEmpty(initialEnquiries));
  const [page, setPage] = useState(1);
  // Enquiries handled in this view stay visible (with their invitation link) until the view changes.
  const [handledIds, setHandledIds] = useState<Set<string>>(() => new Set());
  const { notify } = useToast();

  const visible = useMemo(() => enquiries.filter((row) => inGroup(group, row.status) || handledIds.has(row.id)), [enquiries, group, handledIds]);
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const paged = visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const markHandled = (id: string) => setHandledIds((ids) => new Set(ids).add(id));

  function selectGroup(next: Group) {
    setGroup(next); setPage(1); setHandledIds(new Set());
  }

  async function load() {
    setMessage("");
    const supabase = createClient();
    const { data, error } = await supabase.rpc("list_enquiries_for_staff");
    if (error) throw new Error(error.message);
    setEnquiries(data || []);
    setHandledIds(new Set());
    notify(`${data?.length || 0} enquiries loaded.`);
  }

  async function approve(enquiry: StaffEnquiry) {
    setPendingId(enquiry.id);
    setMessage("");
    try {
      const supabase = createClient();
      const { data: token, error } = await supabase.rpc("approve_enquiry_and_create_invitation", { p_enquiry_id: enquiry.id });
      if (error || !token) throw new Error(error?.message || "Invitation token was not returned.");
      const url = new URL("/membership-invite", window.location.origin);
      url.searchParams.set("token", token);
      setInvitationLinks((links) => ({ ...links, [enquiry.id]: url.href }));
      markHandled(enquiry.id);
      setEnquiries((rows) => rows.map((row) => row.id === enquiry.id ? { ...row, status: "approved" } : row));
      notify(`Invitation emailed to ${enquiry.email}. The secure link can also be copied here if it does not arrive.`, "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Invitation could not be generated.", "error");
    } finally {
      setPendingId(null);
    }
  }

  async function copyLink(id: string) {
    const link = invitationLinks[id];
    if (!link) return;
    await navigator.clipboard.writeText(link);
    notify("Invitation link copied.", "success");
  }

  async function reissueAndCopy(enquiry: StaffEnquiry) {
    setMenuId(null);
    setPendingId(enquiry.id);
    setMessage("");
    try {
      const supabase = createClient();
      const { data: token, error } = await supabase.rpc("reissue_enquiry_invitation", { p_enquiry_id: enquiry.id });
      if (error || !token) throw new Error(error?.message || "Invitation token was not returned.");
      const url = new URL("/membership-invite", window.location.origin);
      url.searchParams.set("token", token);
      await navigator.clipboard.writeText(url.href);
      setInvitationLinks((links) => ({ ...links, [enquiry.id]: url.href }));
      notify(`A fresh invitation was emailed to ${enquiry.email} and its link copied. Any earlier unused link no longer works.`, "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "The approval link could not be copied.", "error");
    } finally {
      setPendingId(null);
    }
  }

  async function reject() {
    if (!rejectTarget) return;
    const enquiry = rejectTarget;
    setPendingId(enquiry.id);
    setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("reject_enquiry", { p_enquiry_id: enquiry.id });
      if (error) throw new Error(error.message);
      markHandled(enquiry.id);
      setEnquiries((rows) => rows.map((row) => row.id === enquiry.id ? { ...row, status: "rejected" } : row));
      setInvitationLinks((links) => {
        const next = { ...links };
        delete next[enquiry.id];
        return next;
      });
      setRejectTarget(null);
      setMenuId(null);
      notify(`The enquiry from ${enquiry.full_name} was rejected.`, "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "The enquiry could not be rejected.", "error");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="staff-workspace">
      <div className="staff-toolbar">
        <div className="event-status-filter-next" role="group" aria-label="Filter enquiries by status">
          {GROUPS.map((option) => (
            <button type="button" key={option.value} aria-pressed={group === option.value} onClick={() => selectGroup(option.value)}>
              {option.label}<span>{enquiries.filter((row) => inGroup(option.value, row.status)).length}</span>
            </button>
          ))}
        </div>
        <button className="button button-secondary" type="button" onClick={() => load().catch((error) => notify(error.message, "error"))}>Refresh</button>
      </div>
      {message && <p className="form-message" role="alert">{message}</p>}
      <div className="enquiry-list">
        {paged.length === 0 ? <p className="staff-empty">{GROUPS.find((option) => option.value === group)?.empty}</p> : paged.map((enquiry) => (
          <article className="enquiry-card" key={enquiry.id}>
            {enquiry.status === "approved" && (
              <div
                className="enquiry-menu"
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setMenuId(null);
                }}
              >
                <button
                  className="enquiry-menu-trigger"
                  type="button"
                  aria-label={`Actions for ${enquiry.full_name}`}
                  aria-haspopup="menu"
                  aria-expanded={menuId === enquiry.id}
                  disabled={pendingId === enquiry.id}
                  onClick={() => setMenuId((current) => current === enquiry.id ? null : enquiry.id)}
                  onKeyDown={(event) => { if (event.key === "Escape") setMenuId(null); }}
                >
                  ⋯
                </button>
                {menuId === enquiry.id && (
                  <div className="enquiry-menu-popover" role="menu">
                    <button type="button" role="menuitem" onClick={() => reissueAndCopy(enquiry)}>Copy approval link</button>
                  </div>
                )}
              </div>
            )}
            <div>
              <span className={`staff-status staff-status-${enquiry.status}`}>{enquiry.status}</span>
              <h2>{enquiry.full_name}</h2>
              <p>{enquiry.email} · {enquiry.phone}</p>
              {enquiry.created_at && <small>Received {formatDate(enquiry.created_at)}</small>}
            </div>
            {(enquiry.status === "new" || enquiry.status === "contacted") && (
              <div className="enquiry-actions">
                <button className="button button-primary" type="button" disabled={pendingId === enquiry.id} onClick={() => approve(enquiry)}>
                  {pendingId === enquiry.id ? "Generating…" : "Approve & generate link"}
                </button>
                <button className="button button-danger" type="button" disabled={pendingId === enquiry.id} onClick={() => setRejectTarget(enquiry)}>
                  Reject enquiry
                </button>
              </div>
            )}
            {invitationLinks[enquiry.id] && (
              <div className="invitation-output">
                <input readOnly value={invitationLinks[enquiry.id]} aria-label={`Invitation link for ${enquiry.full_name}`} />
                <button className="button button-secondary" type="button" onClick={() => copyLink(enquiry.id)}>Copy link</button>
              </div>
            )}
          </article>
        ))}
      </div>
      {pages > 1 && (
        <nav className="member-pagination-next" aria-label="Enquiry pages">
          <button className="button button-secondary" type="button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
          <span>Page {currentPage} of {pages} · {visible.length} enquiries</span>
          <button className="button button-secondary" type="button" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Next</button>
        </nav>
      )}
      <ConfirmationDialog
        open={Boolean(rejectTarget)}
        title="Reject this enquiry?"
        confirmLabel="Reject enquiry"
        pendingLabel="Rejecting…"
        pending={Boolean(pendingId)}
        onClose={() => !pendingId && setRejectTarget(null)}
        onConfirm={reject}
      >
        <p>You are about to reject the enquiry from {rejectTarget?.full_name}.</p>
        <p>The enquiry will be marked rejected and the decision will be recorded in the staff audit trail.</p>
      </ConfirmationDialog>
    </div>
  );
}

