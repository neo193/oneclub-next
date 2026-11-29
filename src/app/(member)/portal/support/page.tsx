import type { Metadata } from "next";
import { Suspense } from "react";
import { MemberSupportForm } from "@/components/member/support-form";
import { requireProfile } from "@/lib/auth/profile";
import { allowedSupportTopics } from "@/lib/support/topics";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Member Support",
  description: "Private member concierge and assistance for One Club members.",
  robots: { index: false, follow: false },
};

export default async function MemberSupportPage() {
  const profile = await requireProfile("/portal/support");
  const supabase = await createClient();
  const [{ data: claimsData }, { data: activeTickets, error: ticketsError }, { data: bookings }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.rpc("list_my_support_requests"),
    // Only needed for members who can no longer open the Events page themselves.
    profile.membership_state === "active" ? Promise.resolve({ data: [] }) : supabase.rpc("get_my_event_bookings"),
  ]);
  const userEmail = String(claimsData?.claims?.email || "");
  // can_cancel is computed by the database: a pending or confirmed booking for an event that has not started.
  const hasEventBookingNeedingAttention = (bookings || []).some((booking) => booking.can_cancel || booking.payment_status === "refund_pending");
  const topics = allowedSupportTopics(profile.membership_state, hasEventBookingNeedingAttention);

  return (
    <section className="section member-page">
      <Suspense fallback={<p className="portal-loading">Loading support concierge…</p>}>
        <MemberSupportForm
          profile={profile}
          userEmail={userEmail}
          topics={topics}
          initialTickets={activeTickets || []}
          ticketsError={ticketsError?.message || ""}
        />
      </Suspense>
    </section>
  );
}
