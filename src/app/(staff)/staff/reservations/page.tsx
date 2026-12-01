import type { Metadata } from "next";
import { ConciergeReservationsWorkspace } from "@/components/staff/concierge-reservations-workspace";
import { requireStaffWorkspace } from "@/lib/staff/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Partner Reservations",
  description: "Concierge view of member reservations at partner properties.",
  robots: { index: false, follow: false },
};

export default async function ConciergeReservationsPage() {
  await requireStaffWorkspace("/staff/reservations");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_property_reservations_for_concierge");
  return (
    <section className="section staff-page">
      <p className="eyebrow"><span />CONCIERGE</p>
      <h1>Partner reservations</h1>
      <p className="page-intro">Properties reply through their emailed link. When a reply is overdue, call the property and record their answer here.</p>
      <ConciergeReservationsWorkspace initialReservations={data || []} initialError={error ? `Reservations could not be loaded: ${error.message}` : ""} />
    </section>
  );
}
