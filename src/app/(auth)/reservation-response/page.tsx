import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { PropertyReservationResponse } from "@/components/auth/property-reservation-response";

export const metadata: Metadata = { title: "Reservation Request", robots: { index: false, follow: false } };

export default async function ReservationResponsePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return <AuthShell eyebrow="Partner reservation" title={<>Member<br /><em>reservation.</em></>} description="A One Club member has asked to visit. Please confirm, suggest another time or decline. This private link is for your reservations team only." returnHref="/" returnLabel="One Club">
    <PropertyReservationResponse token={token ?? null} />
  </AuthShell>;
}
