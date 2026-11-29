import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { persistent } from "@/lib/utils/toast";
import { UrlNotice } from "@/components/ui/url-notice";
import { safeInternalPath } from "@/lib/auth/redirects";

export const metadata: Metadata = { title: "Login", description: "Secure One Club member and staff login.", robots: { index: false, follow: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; password?: string; account?: string }> }) {
  const params = await searchParams;
  const notice = params.error
    ? { message: params.error, tone: "error" as const, duration: undefined }
    : params.password === "updated"
      ? { message: "Password updated successfully. Sign in with your new password.", tone: "success" as const, duration: persistent }
      : params.account === "deleted"
        ? { message: "Your account has been permanently deleted. Booking and payment records are retained anonymously.", tone: "success" as const, duration: persistent }
        : null;
  return (
    <AuthShell eyebrow="Private access" title={<>Welcome<br /><em>back.</em></>} description="Sign in to continue to the appropriate member, staff or administrator portal.">
      {notice && <UrlNotice message={notice.message} tone={notice.tone} duration={notice.duration} clearParams={["error", "password", "account"]} />}
      <LoginForm nextPath={safeInternalPath(params.next)} />
    </AuthShell>
  );
}
