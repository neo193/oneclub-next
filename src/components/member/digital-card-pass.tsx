"use client";

import QRCode from "qrcode";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/toast-provider";

const REFRESH_SECONDS = 60; // passes last 90 s, so a fresh one is always ready before expiry

// Short-lived QR for arrival checks at partner properties. Each code works for
// 90 seconds, so a screenshot or forwarded image is useless soon after.
export function DigitalCardPass() {
  const { notify } = useToast();
  const [open, setOpen] = useState(false);
  const [svg, setSvg] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const expiresAt = useRef(0);

  const refresh = useCallback(async () => {
    const { data, error } = await createClient().rpc("issue_my_card_pass");
    if (error || !data) { notify(error?.message || "Your card code could not be created.", "error"); setOpen(false); return; }
    const url = new URL("/verify", window.location.origin);
    url.searchParams.set("pass", data.token);
    setSvg(await QRCode.toString(url.href, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0b0a08", light: "#f3eee4" } }));
    expiresAt.current = new Date(data.expires_at).getTime();
  }, [notify]);

  useEffect(() => {
    if (!open) return;
    const first = window.setTimeout(() => void refresh(), 0);
    const renew = window.setInterval(() => void refresh(), REFRESH_SECONDS * 1000);
    const tick = window.setInterval(() => setSecondsLeft(Math.max(0, Math.round((expiresAt.current - Date.now()) / 1000))), 1000);
    return () => { window.clearTimeout(first); window.clearInterval(renew); window.clearInterval(tick); };
  }, [open, refresh]);

  if (!open) return <button className="button button-secondary digital-pass-open-next" type="button" onClick={() => setOpen(true)}>Show my verification code</button>;
  return <div className="digital-pass-next" role="region" aria-label="Membership verification code">
    <p className="eyebrow compact">Show this at the property</p>
    {svg ? <div className="digital-pass-qr-next" dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="digital-pass-qr-next loading">Creating code…</div>}
    <p className="digital-pass-note-next">The property scans this to confirm your membership and today&apos;s reservation. It renews every minute{secondsLeft ? ` · valid for ${secondsLeft}s` : ""}. Please also carry photo ID.</p>
    <button className="text-button" type="button" onClick={() => { setOpen(false); setSvg(""); }}>Hide code</button>
  </div>;
}
