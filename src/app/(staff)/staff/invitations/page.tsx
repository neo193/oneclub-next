import type { Metadata } from "next";
import { ComplimentaryInvitationsPanel } from "@/components/staff/complimentary-invitations-panel";
import { InvitationsWorkspace } from "@/components/staff/invitations-workspace";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import type { ComplimentaryInvitation, ManagedMembershipTier, StaffEnquiry } from "@/types/database";

export const metadata: Metadata = {
  title: "Invitation Operations",
  description: "Review One Club enquiries and issue approved membership invitations.",
  robots: { index: false, follow: false },
};

export default async function InvitationsPage() {
  const profile = await requireProfile("/staff/invitations");
  const supabase = await createClient();
  const isAdministrator = profile.app_role === "admin";
  const [{ data, error }, tiers, complimentary] = await Promise.all([
    supabase.rpc("list_enquiries_for_staff"),
    isAdministrator ? supabase.rpc("list_membership_tiers_for_admin") : Promise.resolve({ data: null, error: null }),
    isAdministrator ? supabase.rpc("list_complimentary_invitations") : Promise.resolve({ data: null, error: null }),
  ]);
  return (
    <section className="section staff-page">
      <p className="eyebrow"><span />INVITATION OPERATIONS</p>
      <h1>Enquiries &amp;<br /><em>approvals.</em></h1>
      <p className="page-intro">Review membership enquiries and generate a secure invitation link after approval.</p>
      <InvitationsWorkspace
        initialEnquiries={(data || []) as StaffEnquiry[]}
        initialError={error ? "Enquiries could not be loaded. Please retry." : ""}
      />
      {isAdministrator && (
        <ComplimentaryInvitationsPanel
          tiers={(tiers.data || []) as ManagedMembershipTier[]}
          initialInvitations={(complimentary.data || []) as ComplimentaryInvitation[]}
          initialError={tiers.error || complimentary.error ? "Complimentary invitations could not be loaded. If this is new, run migration 056 first." : ""}
        />
      )}
    </section>
  );
}
