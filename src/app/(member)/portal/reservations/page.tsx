import type { Metadata } from "next";
import { PropertyReservationsView } from "@/components/member/property-reservations-view";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth/profile";
import { reservationsEnabled } from "@/lib/features";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Partner Reservations",
  description: "Request stays and visits at One Club partner properties.",
  robots: { index: false, follow: false },
};

export default async function MemberReservationsPage({ searchParams }: { searchParams: Promise<{ property?: string; partner?: string }> }) {
  const profile = await requireProfile("/portal/reservations");
  if (!reservationsEnabled()) redirect("/portal/benefits");
  const { property, partner } = await searchParams;
  if (profile.membership_state !== "active") {
    return <section className="section member-page">
      <p className="eyebrow"><span />PARTNER RESERVATIONS</p>
      <h1>Reservations</h1>
      <p className="access-message">An active membership is required to request reservations at partner properties. Visit My Portal for information about your membership status.</p>
    </section>;
  }
  const supabase = await createClient();
  const [propertiesRes, reservationsRes, accessRes] = await Promise.all([
    supabase.rpc("get_reservable_properties"),
    supabase.rpc("list_my_property_reservations"),
    supabase.rpc("get_my_reservation_access"),
  ]);
  const error = propertiesRes.error?.message || reservationsRes.error?.message;
  return <section className="section member-page">
    <p className="eyebrow"><span />PARTNER RESERVATIONS</p>
    <h1>Reservations</h1>
    <p className="page-intro">Request a stay, day visit or appointment at a partner property. The property confirms directly, usually within a few hours, and our concierge follows up if they have not replied.</p>
    <PropertyReservationsView properties={propertiesRes.data || []} initialReservations={reservationsRes.data || []} initialPropertyId={property} initialQuery={partner} access={accessRes.data ?? null} initialError={error ? `Reservations could not be loaded: ${error}` : ""} />
  </section>;
}
