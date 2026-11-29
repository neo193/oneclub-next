"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

// Supabase can deliver auth results in the URL fragment (#access_token=… or
// #error=…), e.g. recovery emails sent from the dashboard before the email
// templates point at /auth/confirm, or expired links. The server never sees the
// fragment, so it is handled here on whichever page the link lands on.
export function AuthHashHandler() {
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!hash || (!hash.includes("access_token=") && !hash.includes("error="))) return;
    const params = new URLSearchParams(hash);
    const clearHash = () => window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);

    if (params.get("error")) {
      clearHash();
      const message = params.get("error_code") === "otp_expired"
        ? "This email link has expired. Request a new one below."
        : "This email link is invalid. Request a new one below.";
      window.location.replace(`/forgot-password?error=${encodeURIComponent(message)}`);
      return;
    }

    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");
    if (params.get("type") !== "recovery" || !accessToken || !refreshToken) return;
    clearHash();
    void createClient().auth.setSession({ access_token: accessToken, refresh_token: refreshToken }).then(({ error }) => {
      window.location.replace(error
        ? `/forgot-password?error=${encodeURIComponent("This recovery link is invalid or has expired. Request a new one below.")}`
        : "/reset-password");
    });
  }, []);

  return null;
}
