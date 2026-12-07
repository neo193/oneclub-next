"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { useToast } from "@/components/ui/toast-provider";
import { createClient } from "@/lib/supabase/client";
import type { MyPropertyReservation, MyReservationAccess, ReservableProperty, VisitType } from "@/types/database";

const when = (value: string | null) => value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value)) : "—";
// datetime-local value for "now + minutes" in the browser's time zone.
const localInput = (minutesAhead: number) => { const date = new Date(Date.now() + minutesAhead * 60000); return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const statusLabel: Record<MyPropertyReservation["status"], string> = {
  requested: "Awaiting property", alternative_proposed: "New time suggested", confirmed: "Confirmed", declined: "Declined",
  cancelled: "Cancelled", expired: "No response in time", completed: "Completed", attended: "Attended", no_show: "Missed",
};
const openStatuses = ["requested", "alternative_proposed", "confirmed"];
// Compact card times: "Mon 21 Dec" over "12:00 pm"; the year only when it is not this year.
function cardDate(value: string | null) {
  if (!value) return { day: "—", time: "" };
  const date = new Date(value);
  const year = (d: Date) => new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone: "Asia/Kolkata" }).format(d);
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", ...(year(date) !== year(new Date()) ? { year: "numeric" } : {}), timeZone: "Asia/Kolkata" }).format(date).replace(",", "");
  const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).format(date);
  return { day, time };
}
function ReservationTimes({ kind, start, end, muted = false }: { kind: VisitType; start: string | null; end: string | null; muted?: boolean }) {
  const slots = kind === "stay" ? [["Check-in", start], ["Check-out", end]] as const : [["When", start]] as const;
  return <dl className={`reservation-times-next${muted ? " muted" : ""}${slots.length === 1 ? " single" : ""}`}>
    {slots.map(([label, value]) => { const { day, time } = cardDate(value); return <div key={label}><dt>{label}</dt><dd>{day}<small>{time}</small></dd></div>; })}
  </dl>;
}
const PAGE_SIZE = 5;

const visitBadges = (types: VisitType[]) => types.map((type) => <span className="property-picker-badge-next" key={type}>{type === "stay" ? "Stay" : "Visit"}</span>);

// Searchable property chooser for many properties: text search across name, partner, category and
// address, category chips, and a stay/visit filter. Collapses to the chosen property once selected.
function PropertyPicker({ properties, selected, onSelect, initialQuery }: { properties: ReservableProperty[]; selected?: ReservableProperty; onSelect: (id: string) => void; initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery || "");
  const [category, setCategory] = useState("");
  const [kind, setKind] = useState<VisitType | "">("");
  const [browsing, setBrowsing] = useState(!selected);
  const categories = useMemo(() => [...new Set(properties.map((item) => item.category.trim()))].sort((a, b) => a.localeCompare(b, "en-IN")), [properties]);
  const offersBoth = properties.some((item) => item.visit_types.includes("stay")) && properties.some((item) => item.visit_types.includes("visit"));
  const matches = useMemo(() => {
    const search = query.trim().toLowerCase();
    return properties.filter((item) => (!category || item.category.trim() === category) && (!kind || item.visit_types.includes(kind))
      && (!search || [item.property_name, item.partner_name, item.category, item.address].some((value) => value.toLowerCase().includes(search))));
  }, [properties, query, category, kind]);

  if (selected && !browsing) return <div className="property-picker-selected-next">
    <div>
      <p className="eyebrow compact">Property</p>
      <strong>{selected.property_name}</strong>
      <small>{selected.partner_name !== selected.property_name ? `${selected.partner_name} · ` : ""}{selected.category}</small>
      <small>{selected.address}</small>
      <div className="property-picker-badges-next">{visitBadges(selected.visit_types)}</div>
    </div>
    <button className="text-button" type="button" onClick={() => setBrowsing(true)}>Change</button>
  </div>;

  return <div className="property-picker-next">
    <label>Find a property<input type="search" value={query} onChange={(change) => setQuery(change.target.value)} placeholder="Search by name, partner, area or category" /></label>
    {(categories.length > 1 || offersBoth) && <div className="property-picker-chips-next" role="group" aria-label="Filter properties">
      {categories.length > 1 && <>
        <button type="button" aria-pressed={!category} onClick={() => setCategory("")}>All</button>
        {categories.map((item) => <button type="button" key={item} aria-pressed={category === item} onClick={() => setCategory(category === item ? "" : item)}>{item}</button>)}
      </>}
      {offersBoth && <span className="property-picker-kind-next">
        <button type="button" aria-pressed={kind === "stay"} onClick={() => setKind(kind === "stay" ? "" : "stay")}>Stays</button>
        <button type="button" aria-pressed={kind === "visit"} onClick={() => setKind(kind === "visit" ? "" : "visit")}>Visits</button>
      </span>}
    </div>}
    <p className="property-picker-count-next" aria-live="polite">{matches.length} {matches.length === 1 ? "property" : "properties"}</p>
    <ul className="property-picker-list-next">
      {matches.length === 0 ? <li className="property-picker-empty-next">No properties match. Try another search or category.</li> : matches.map((item) => <li key={item.property_id}>
        <button type="button" aria-pressed={selected?.property_id === item.property_id} onClick={() => { onSelect(item.property_id); setBrowsing(false); }}>
          <span className="property-picker-text-next">
            <strong>{item.property_name}</strong>
            <small>{[item.partner_name !== item.property_name ? item.partner_name : null, item.category, item.address].filter(Boolean).join(" · ")}</small>
          </span>
          <span className="property-picker-badges-next">{visitBadges(item.visit_types)}</span>
        </button>
      </li>)}
    </ul>
    {selected && <button className="text-button" type="button" onClick={() => setBrowsing(false)}>Keep {selected.property_name}</button>}
  </div>;
}

export function PropertyReservationsView({ properties, initialReservations, initialPropertyId, initialQuery, initialError, access }: {
  properties: ReservableProperty[]; initialReservations: MyPropertyReservation[]; initialPropertyId?: string; initialQuery?: string; initialError?: string; access?: MyReservationAccess | null;
}) {
  const { notify } = useToast();
  const [reservations, setReservations] = useState(initialReservations);
  const [propertyId, setPropertyId] = useState(properties.some((item) => item.property_id === initialPropertyId) ? initialPropertyId! : "");
  const property = properties.find((item) => item.property_id === propertyId);
  const [kindChoice, setKindChoice] = useState<VisitType>("visit");
  const kind: VisitType = property ? (property.visit_types.includes(kindChoice) ? kindChoice : property.visit_types[0]) : kindChoice;
  const [guests, setGuests] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [page, setPage] = useState(1);
  const [cancelTarget, setCancelTarget] = useState<MyPropertyReservation | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const listRef = useRef<HTMLElement>(null);
  const [formVersion, setFormVersion] = useState(0);

  const upcoming = useMemo(() => reservations.filter((item) => openStatuses.includes(item.status)).sort((a, b) => a.starts_at.localeCompare(b.starts_at)), [reservations]);
  const past = useMemo(() => reservations.filter((item) => !openStatuses.includes(item.status)), [reservations]);
  const visible = tab === "upcoming" ? upcoming : past;
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const paged = visible.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  async function reload() {
    const { data, error } = await createClient().rpc("list_my_property_reservations");
    if (error) throw new Error(error.message);
    setReservations(data || []);
  }

  function chooseProperty(id: string) {
    setPropertyId(id);
    const next = properties.find((item) => item.property_id === id);
    setGuests((list) => list.slice(0, next?.max_guests ?? 0));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!property) { notify("Choose a property first.", "error"); return; }
    const values = new FormData(event.currentTarget);
    const iso = (name: string) => { const value = String(values.get(name) || ""); return value ? new Date(value).toISOString() : null; };
    setPending(true);
    try {
      const { data: reference, error } = await createClient().rpc("request_property_reservation", {
        p_property_id: property.property_id, p_kind: kind,
        p_starts_at: iso(kind === "stay" ? "check_in" : "visit_at") || "",
        p_ends_at: kind === "stay" ? iso("check_out") : null,
        p_rooms: kind === "stay" ? Number(values.get("rooms") || 1) : null,
        p_service: kind === "visit" ? String(values.get("service") || "").trim() || null : null,
        p_guest_names: guests.map((name) => name.trim()).filter(Boolean),
        p_note: String(values.get("note") || "").trim() || null,
      });
      if (error) throw new Error(error.message);
      notify(`Request ${reference} sent to ${property.property_name}. We will email you as soon as they reply.`, "success", 9000);
      setGuests([]); setFormVersion((value) => value + 1); setTab("upcoming"); setPage(1);
      await reload();
      window.setTimeout(() => listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
    } catch (error) { notify(error instanceof Error ? error.message : "The request could not be sent.", "error"); }
    finally { setPending(false); }
  }

  async function answerAlternative(item: MyPropertyReservation, accept: boolean) {
    setPending(true);
    try {
      const { error } = await createClient().rpc("answer_property_reservation_alternative", { p_id: item.id, p_accept: accept });
      if (error) throw new Error(error.message);
      notify(accept ? `Confirmed for ${when(item.proposed_starts_at)}.` : "Suggested time declined; the request has been cancelled.", accept ? "success" : "info");
      await reload();
    } catch (error) { notify(error instanceof Error ? error.message : "Your answer could not be saved.", "error"); }
    finally { setPending(false); }
  }

  async function cancel() {
    if (!cancelTarget) return;
    setPending(true);
    try {
      const { error } = await createClient().rpc("cancel_my_property_reservation", { p_id: cancelTarget.id, p_reason: cancelReason.trim() || null });
      if (error) throw new Error(error.message);
      notify(`Reservation ${cancelTarget.reference} cancelled. ${cancelTarget.property_name} has been told.`, "success");
      setCancelTarget(null); setCancelReason("");
      await reload();
    } catch (error) { notify(error instanceof Error ? error.message : "The reservation could not be cancelled.", "error"); }
    finally { setPending(false); }
  }

  if (initialError) return <p className="access-message">{initialError}</p>;

  return <div className="event-booking-layout">
    <div className="member-event-list">
      <article className="member-event-card">
        <p className="eyebrow compact">New request</p>
        <h2>Request a reservation</h2>
        {access?.paused ? <p className="reservation-paused-next">Your reservation access is paused after two missed or misused reservations. Please contact our concierge through <a href="/portal/support?category=reservation_change">Support</a> to have it reviewed.</p> : access?.strikes ? <p className="reservation-strike-next">A missed reservation is on your record from the last 180 days. A second one pauses reservation access until concierge reviews it.</p> : null}
        {access?.paused ? null : properties.length === 0 ? <p>No partner properties are taking reservations through One Club yet. For anything else, contact concierge through Support.</p> :
        <form className="event-reserve-form reservation-form-next" onSubmit={submit} key={formVersion}>
          <PropertyPicker properties={properties} selected={property} onSelect={chooseProperty} initialQuery={initialQuery} />
          {property && <>
            {property.visit_types.length > 1 && <div className="booking-filters reservation-kind-next" role="group" aria-label="Reservation type">
              <button className={`booking-filter ${kind === "stay" ? "active" : ""}`} type="button" onClick={() => setKindChoice("stay")}>Stay</button>
              <button className={`booking-filter ${kind === "visit" ? "active" : ""}`} type="button" onClick={() => setKindChoice("visit")}>Day visit / appointment</button>
            </div>}
            {kind === "stay" ? <div className="reservation-fields-next">
              <label>Check-in<input name="check_in" type="datetime-local" min={localInput(60)} required /></label>
              <label>Check-out<input name="check_out" type="datetime-local" min={localInput(120)} required /></label>
              <label>Rooms<select name="rooms" defaultValue="1">{Array.from({ length: 10 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select></label>
            </div> : <div className="reservation-fields-next">
              <label>Date and time<input name="visit_at" type="datetime-local" min={localInput(60)} required /></label>
              <label>Service (optional)<input name="service" maxLength={120} placeholder="e.g. Deep-tissue massage, day pass" /></label>
            </div>}
            <div className="event-guest-control">
              <div className="event-party-summary"><strong>{guests.length ? `Member + ${guests.length} ${guests.length === 1 ? "guest" : "guests"}` : "Member only"}</strong><span>{property.max_guests ? `Up to ${property.max_guests} ${property.max_guests === 1 ? "guest" : "guests"}` : "Guests not permitted here"}</span></div>
              {guests.length > 0 && <div className="event-guest-list">{guests.map((name, index) => <div className="event-guest-row" key={index}>
                <label>Guest {index + 1} name<input value={name} maxLength={100} required placeholder="Full name as on photo ID" onChange={(change) => setGuests((list) => list.map((item, position) => position === index ? change.target.value : item))} /></label>
                <button className="text-button danger-text" type="button" onClick={() => setGuests((list) => list.filter((_, position) => position !== index))}>Remove</button>
              </div>)}</div>}
              {guests.length < property.max_guests && <button className="text-button guest-add" type="button" onClick={() => setGuests((list) => [...list, ""])}>+ Add guest</button>}
            </div>
            <label>Note to the property (optional)<textarea name="note" maxLength={500} placeholder="Preferences, occasion or questions" /></label>
            <p className="reservation-rules-next">The reservation is in your name and you must attend in person; guests can only attend with you. Please bring photo ID and your membership card (or the digital card in My Portal). Payment is made directly to the property.</p>
            <button className="button button-primary" type="submit" disabled={pending}>{pending ? "Sending…" : "Send request"}</button>
          </>}
        </form>}
      </article>
    </div>

    <aside ref={listRef} className="my-bookings-panel">
      <h2>My Reservations</h2>
      <div className="booking-filters reservation-tabs-next">
        <button className={`booking-filter ${tab === "upcoming" ? "active" : ""}`} type="button" onClick={() => { setTab("upcoming"); setPage(1); }}>Upcoming ({upcoming.length})</button>
        <button className={`booking-filter ${tab === "past" ? "active" : ""}`} type="button" onClick={() => { setTab("past"); setPage(1); }}>Past &amp; closed ({past.length})</button>
      </div>
      <div className="my-bookings">
        {paged.length === 0 ? <p className="benefits-empty" style={{ margin: 0 }}>{tab === "upcoming" ? "No upcoming reservations." : "No past reservations."}</p> : paged.map((item) => {
          const reason = item.status === "declined" ? item.decline_reason : item.status === "cancelled" && item.cancelled_by === "club" ? item.cancellation_reason : null;
          const suggested = item.status === "alternative_proposed";
          return <article className={`reservation-card-next status-${item.status}`} key={item.id}>
            <header className="reservation-card-head-next">
              <span className="reservation-status-next">{statusLabel[item.status]}{item.status === "cancelled" && item.cancelled_by === "club" ? " by One Club" : ""}</span>
              <span className="reservation-ref-next">{item.reference}</span>
            </header>
            <h3>{item.property_name}</h3>
            <p className="reservation-meta-next">{[item.partner_name !== item.property_name ? item.partner_name : null, item.kind === "stay" ? `Stay · ${item.rooms} ${item.rooms === 1 ? "room" : "rooms"}` : item.service || "Visit", item.guest_names.length ? `with ${item.guest_names.join(", ")}` : "Member only"].filter(Boolean).join(" · ")}</p>
            <ReservationTimes kind={item.kind} start={item.starts_at} end={item.ends_at} muted={suggested} />
            {item.property_note && <p className="reservation-quote-next"><span>From the property</span>{item.property_note}</p>}
            {reason && <p className="reservation-quote-next"><span>Reason</span>{reason}</p>}
            {suggested && <div className="reservation-suggestion-next">
              <p className="reservation-suggestion-label-next">The property suggested instead</p>
              <ReservationTimes kind={item.kind} start={item.proposed_starts_at} end={item.proposed_ends_at} />
              <div className="reservation-suggestion-actions-next">
                <button className="button button-primary" type="button" disabled={pending} onClick={() => answerAlternative(item, true)}>Accept new time</button>
                <button className="button button-secondary" type="button" disabled={pending} onClick={() => answerAlternative(item, false)}>Decline</button>
              </div>
            </div>}
            {item.can_cancel && <footer className="reservation-card-foot-next"><button className="text-button danger-text" type="button" disabled={pending} onClick={() => setCancelTarget(item)}>Cancel reservation</button></footer>}
          </article>;
        })}
      </div>
      {pages > 1 && <nav className="booking-pagination" aria-label="Reservation pages">
        <button className="text-button" type="button" disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</button>
        <span>Page {current} of {pages}</span>
        <button className="text-button" type="button" disabled={current === pages} onClick={() => setPage(current + 1)}>Next</button>
      </nav>}
    </aside>

    <ConfirmationDialog open={Boolean(cancelTarget)} title={`Cancel reservation ${cancelTarget?.reference || ""}?`} confirmLabel="Cancel reservation" cancelLabel="Keep reservation" pendingLabel="Cancelling…" pending={pending} onClose={() => setCancelTarget(null)} onConfirm={() => void cancel()}>
      <p>{cancelTarget?.property_name} will be told straight away.</p>
      <label className="event-cancel-field-next">Reason (optional, shared with the property)<textarea value={cancelReason} onChange={(change) => setCancelReason(change.target.value)} maxLength={300} /></label>
    </ConfirmationDialog>
  </div>;
}
