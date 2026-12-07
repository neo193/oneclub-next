import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { MemberCardVerificationView } from "@/components/auth/member-card-verification";

export const metadata: Metadata = { title: "Member Verification", robots: { index: false, follow: false } };

export default async function VerifyMemberPage({ searchParams }: { searchParams: Promise<{ pass?: string }> }) {
  const { pass } = await searchParams;
  return <AuthShell eyebrow="Partner verification" title={<>Member<br /><em>verification.</em></>} description="For One Club partner properties: confirm a member's identity at arrival. Codes are shown live in the member's portal and expire within 90 seconds." returnHref="/" returnLabel="One Club">
    <MemberCardVerificationView pass={pass ?? null} />
  </AuthShell>;
}
