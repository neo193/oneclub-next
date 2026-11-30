import type { Metadata } from "next";
import { ContentGrid, ContentPanel } from "@/components/public/content-panel";
import { PageHero } from "@/components/public/page-hero";
import { PublicMembershipTiers } from "@/components/public/public-membership-tiers";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Membership", description: "Explore invitation-only membership of One Club." };

export default function MembershipPage() {
  return <>
    <PageHero eyebrow="Invitation only" title={<>One Club <em>Membership.</em></>}>
      <p>A private community offered by invitation to approved applicants, with preferential care across our partner network, curated member gatherings and personal assistance from the One Club team.</p>
    </PageHero>
    <PublicMembershipTiers />
    <ContentGrid>
      <ContentPanel>
        <h2>Member privileges</h2>
        <ul>
          <li>Access to the complete partner and benefit catalogue</li>
          <li>Preferential care and selected partner offers</li>
          <li>Eligibility for curated member events</li>
          <li>Concierge assistance through the member portal</li>
        </ul>
      </ContentPanel>
      <ContentPanel>
        <h2>Your membership</h2>
        <p>Every member receives a personal member identifier and a private member portal to manage membership, event bookings and support requests, and may opt in to the members-only business directory.</p>
      </ContentPanel>
      <ContentPanel wide>
        <h2>How to join</h2>
        <ul>
          <li>Submit an enquiry and tell us a little about yourself.</li>
          <li>The One Club team reviews every enquiry personally.</li>
          <li>Approved applicants receive a private invitation link, valid for 30 days.</li>
          <li>Accept the invitation, choose a membership and complete payment securely online.</li>
        </ul>
        <Button href="/contact" variant="primary">Request an Enquiry</Button>
      </ContentPanel>
    </ContentGrid>
  </>;
}
