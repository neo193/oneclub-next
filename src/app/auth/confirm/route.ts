import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeInternalPath } from "@/lib/auth/redirects";
import { createClient } from "@/lib/supabase/server";

// Email links (password recovery, sign-up confirmation) point here with a
// one-time token hash. Unlike the PKCE `?code=` flow in /auth/callback, this
// works for emails sent from the Supabase dashboard and when the link is
// opened on a different device or browser from the one that requested it.
const otpTypes: EmailOtpType[] = ["recovery", "signup", "email", "invite", "magiclink", "email_change"];

function destination(rawNext: string | null, origin: string, type: EmailOtpType) {
  const fallback = type === "recovery" ? "/reset-password" : "/portal";
  if (!rawNext) return fallback;
  let path: string;
  try {
    // Templates pass {{ .RedirectTo }}, which is an absolute URL.
    const parsed = new URL(rawNext, origin);
    if (parsed.origin !== origin) return fallback;
    path = `${parsed.pathname}${parsed.search}`;
  } catch {
    return fallback;
  }
  // The app requests links that go to /auth/callback?next=…; unwrap them.
  if (path.startsWith("/auth/callback")) {
    path = new URL(path, origin).searchParams.get("next") || "";
  }
  const safe = safeInternalPath(path, fallback);
  return safe === "/" ? fallback : safe;
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const tokenHash = url.searchParams.get("token_hash");
  const typeParam = url.searchParams.get("type") as EmailOtpType | null;
  const type = typeParam && otpTypes.includes(typeParam) ? typeParam : null;

  if (tokenHash && type) {
    const next = destination(url.searchParams.get("next"), url.origin, type);
    const { error } = await (await createClient()).auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }

  if (type === "recovery") {
    const recovery = new URL("/forgot-password", url.origin);
    recovery.searchParams.set("error", "This recovery link is invalid or has expired. Request a new one below.");
    return NextResponse.redirect(recovery);
  }
  const login = new URL("/login", url.origin);
  login.searchParams.set("error", "This email link is invalid or has expired.");
  return NextResponse.redirect(login);
}
