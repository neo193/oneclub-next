"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { classes } from "@/lib/utils/classes";
import type { PublicUpcomingEvent } from "@/types/database";

// Date only (never the time), in Asia/Kolkata; the year appears only when it differs from now.
function eventDate(value: string) {
  const date = new Date(value);
  const sameYear = new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone: "Asia/Kolkata" });
  const showYear = sameYear.format(date) !== sameYear.format(new Date());
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", ...(showYear ? { year: "numeric" } : {}), timeZone: "Asia/Kolkata" }).format(date);
}

// Public teaser for the next published event, shared by the home page ("home")
// and /events ("panel"). Shows title, date, venue, short summary and audience;
// everything else is for members. Falls back to a general card when no event
// is upcoming or the lookup fails, and stays invisible while loading.
export function UpcomingEventCard({ variant }: { variant: "home" | "panel" }) {
  const [event, setEvent] = useState<PublicUpcomingEvent | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    createClient().rpc("get_public_upcoming_event")
      .abortSignal(controller.signal)
      .then(({ data, error }) => {
        if (controller.signal.aborted) return;
        if (error) console.error("Public upcoming event query failed", error.message);
        else setEvent(data?.[0] || null);
        setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const badge = event?.audience === "founding_members" ? "Founding members only" : "Members only";
  return <article className={classes(variant === "home" ? "event-card" : "content-panel wide", "public-event", loading && "is-loading")} aria-busy={loading}>
    <div>
      <span className="event-date">{event ? `${eventDate(event.starts_at)} · ${event.venue}` : "Upcoming experience"}</span>
      <h3>{event?.title || "Our next gathering is being planned"}</h3>
      <p className="public-event-summary">{event?.summary || "Members receive event invitations, complete details and booking access in the member portal as each gathering is announced."}</p>
    </div>
    <span className="event-status">{badge}</span>
  </article>;
}
