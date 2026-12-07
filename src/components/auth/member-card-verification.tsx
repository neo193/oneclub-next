"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { MemberCardVerification } from "@/types/database";

const when = (value: string | null | undefined) => value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value)) : "—";
const day = (value: string | null | undefined) => value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(value)) : "—";

// What a partner property sees after scanning a member's portal QR code.
export function MemberCardVerificationView({ pass }: { pass: string | null }) {
  const [result, setResult] = useState<MemberCardVerification | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!pass) return;
    let active = true;
    createClient().rpc("verify_member_card", { p_pass: pass }).then(({ data, error }) => {
      if (!active) return;
      if (error || !data) setFailed(true); else setResult(data);
    });
    return () => { active = false; };
  }, [pass]);

  if (!pass || failed || (result && !result.valid && result.reason !== "inactive")) {
    const expired = result?.reason === "expired";
    return <section className="contact-form invite-card verify-card-next invalid">
      <p className="verify-verdict-next">Not verified</p>
      <h3>{expired ? "This code has expired." : "This code is not recognised."}</h3>
      <p>{expired ? "Codes renew every minute. Ask the member to open My Portal and show the code on their screen again, then scan it once more." : "Ask the member to show the verification code from My Portal on their own phone and scan it again. If it still fails, contact the One Club concierge."}</p>
    </section>;
  }
  if (!result) return <section className="contact-form invite-card verify-card-next"><p>Checking membership…</p></section>;

  const r = result;
  const reservations = r.reservations || [];
  return <section className={`contact-form invite-card verify-card-next ${r.valid ? "valid" : "invalid"}`}>
    <p className="verify-verdict-next">{r.valid ? "Active member" : "Membership not active"}</p>
    <h3>{r.member_name}</h3>
    <div className="invite-fact"><small>Member number</small><strong>{r.member_number || "—"}{r.founding_sequence ? ` · Founding Member #${r.founding_sequence}` : ""}</strong></div>
    {r.tier_name && <div className="invite-fact"><small>Membership</small><strong>{r.tier_name}</strong></div>}
    <div className="invite-fact"><small>Member since</small><strong>{day(r.member_since)}</strong></div>
    {!r.valid && <p className="property-response-warning-next">This membership is {String(r.membership_state || "inactive").replace("_", " ")}. Member benefits and reservations should not be honoured; please contact the One Club concierge.</p>}
    <p className="property-response-rules-next">Check that the name on the member&apos;s photo ID matches <strong>{r.member_name}</strong>. Guests are admitted only with the member.</p>
    <h4 className="verify-subhead-next">Reservations around today</h4>
    {reservations.length === 0 ? <p className="property-response-done-next">No confirmed reservation today. Member benefits still apply as agreed with One Club.</p> :
      reservations.map((item) => <div className="verify-reservation-next" key={item.reference}>
        <strong>{item.property_name} · {item.reference}</strong>
        <span>{item.kind === "stay" ? `Stay: ${when(item.starts_at)} to ${when(item.ends_at)}${item.rooms ? ` · ${item.rooms} ${item.rooms === 1 ? "room" : "rooms"}` : ""}` : `Visit: ${when(item.starts_at)}${item.service ? ` · ${item.service}` : ""}`}</span>
        <span>Guests: {item.guests.length ? item.guests.join(", ") : "none"}</span>
      </div>)}
  </section>;
}
