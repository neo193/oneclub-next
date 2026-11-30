"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { classes } from "@/lib/utils/classes";
import type { FeaturedMembershipTier } from "@/types/database";

const term = (months: number | null) => months === null ? "Lifetime" : months === 12 ? "Annual" : `${months} months`;

// Home page membership card. Shows one published tier chosen by
// get_public_featured_membership_tier (premium first, otherwise standard);
// never a price. Falls back to a general card when no tier is published or
// the lookup fails, and keeps that card's shape (hidden) while loading.
export function FeaturedMembershipCard() {
  const [tier, setTier] = useState<FeaturedMembershipTier | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    createClient().rpc("get_public_featured_membership_tier")
      .abortSignal(controller.signal)
      .then(({ data, error }) => {
        if (controller.signal.aborted) return;
        if (error) console.error("Featured membership tier query failed", error.message);
        else setTier(data?.[0] || null);
        setLoading(false);
      });
    return () => controller.abort();
  }, []);

  return <article className={classes("membership-card", "featured-membership", loading && "is-loading")} aria-busy={loading}>
    <span className="membership-label">Invitation only</span>
    {tier ? <>
      <h3>{tier.name}</h3>
      <p className="featured-membership-summary">{tier.summary}</p>
      <div className="membership-meta"><span><small>Membership</small>{term(tier.validity_months)}</span><span><small>Availability</small>{tier.limited ? "Limited" : "Open"}</span></div>
      {tier.other_options && <p className="featured-membership-other">Other membership options are also available. <Link href="/membership">Explore membership</Link></p>}
    </> : <>
      <h3>One Club<br />Membership</h3>
      <p className="featured-membership-summary">Private membership for approved applicants, with partner privileges, curated member events and personal assistance from the One Club team.</p>
      <div className="membership-meta"><span><small>Membership</small>By invitation</span><span><small>Includes</small>Partners & events</span></div>
    </>}
    <Button href="/contact" variant="primary">Request an Enquiry</Button>
  </article>;
}
