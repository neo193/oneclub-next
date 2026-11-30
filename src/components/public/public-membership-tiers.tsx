"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { classes } from "@/lib/utils/classes";
import type { PublicMembershipTier } from "@/types/database";

const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);
const term = (months: number | null) => months === null ? "Lifetime membership" : months === 12 ? "Annual membership" : `${months}-month membership`;
const priceNote = (months: number | null) => months === null ? "One-time fee" : months === 1 ? "For 1 month" : `For ${months} months`;

// Lists the tiers currently published in /staff/tiers. Renders nothing while
// loading, when no tier is published, or if the lookup fails, so the rest of
// the membership page stands on its own.
export function PublicMembershipTiers() {
  const [tiers, setTiers] = useState<PublicMembershipTier[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    createClient().rpc("get_public_membership_tiers")
      .abortSignal(controller.signal)
      .then(({ data, error }) => {
        if (controller.signal.aborted) return;
        if (error) {
          console.error("Public membership tiers query failed", error.message);
          return;
        }
        setTiers(data || []);
      });
    return () => controller.abort();
  }, []);

  if (!tiers.length) return null;

  return <section className="section public-tiers" aria-labelledby="public-tiers-heading">
    <p className="eyebrow"><span />Currently offered</p>
    <h2 id="public-tiers-heading">Membership <em>options.</em></h2>
    <div className="content-grid public-tiers-grid">
      {tiers.map((tier) => <article className={classes("content-panel", "public-tier", tiers.length === 1 && "wide")} key={tier.name}>
        <span className="event-date">{term(tier.validity_months)}{tier.limited ? " · Limited availability" : ""}</span>
        <h3>{tier.name}</h3>
        <p className="public-tier-price">{money(tier.price_paise)}<small>{priceNote(tier.validity_months)}</small></p>
        <p className="public-tier-description">{tier.description}</p>
      </article>)}
    </div>
    <p className="public-tiers-note">Membership options are offered to approved applicants by private invitation. Any applicable taxes are confirmed before payment.</p>
  </section>;
}
