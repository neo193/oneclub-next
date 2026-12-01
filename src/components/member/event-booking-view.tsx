"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { useToast } from "@/components/ui/toast-provider";
import { reconcilePayment, startRazorpayPayment } from "@/lib/payments/razorpay";
import type { MemberEvent, MyEventBooking } from "@/types/database";

function formatRupees(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);
}

function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function EventBookingView({
  initialEvents = [],
  initialBookings = [],
  initialError = "",
}: {
  initialEvents: MemberEvent[];
  initialBookings: MyEventBooking[];
  initialError?: string;
}) {
  const router = useRouter();
  const [events, setEvents] = useState<MemberEvent[]>(initialEvents);
  const [bookings, setBookings] = useState<MyEventBooking[]>(initialBookings);
  const [activeTab, setActiveTab] = useState<"confirmed" | "pending_payment" | "cancelled">("confirmed");
  const [actionPending, setActionPending] = useState<boolean>(false);
  const [cancelTarget, setCancelTarget] = useState<MyEventBooking | null>(null);
  const [bookingPage, setBookingPage] = useState(1);
  const [eventQuery, setEventQuery] = useState("");
  const [eventPage, setEventPage] = useState(1);
  const bookingsRef = useRef<HTMLElement>(null);
  const { notify } = useToast();
  const pageSize = 5;
  const eventPageSize = 4;

  // Per-event guest state tracker: map of eventId -> array of guest names
  const [guestInputs, setGuestInputs] = useState<Record<string, string[]>>({});

  async function reloadData() {
    const supabase = createClient();
    const [eventsRes, bookingsRes] = await Promise.all([
      supabase.rpc("get_member_events"),
      supabase.rpc("get_my_event_bookings"),
    ]);
    if (eventsRes.error) throw new Error(eventsRes.error.message);
    if (bookingsRes.error) throw new Error(bookingsRes.error.message);
    setEvents(eventsRes.data || []);
    setBookings(bookingsRes.data || []);
    router.refresh();
    return bookingsRes.data || [];
  }

  // Brings "My Bookings" into view (beside the list on desktop, below it on mobile).
  function showMyBookings() {
    window.setTimeout(() => bookingsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
  }

  function handleAddGuest(eventId: string, maxGuests: number, availableSeats: number) {
    const current = guestInputs[eventId] || [];
    const maxAllowed = Math.min(maxGuests, availableSeats - 1);
    if (current.length >= maxAllowed) return;
    setGuestInputs({
      ...guestInputs,
      [eventId]: [...current, ""],
    });
  }

  function handleRemoveGuest(eventId: string, index: number) {
    const current = guestInputs[eventId] || [];
    setGuestInputs({
      ...guestInputs,
      [eventId]: current.filter((_, i) => i !== index),
    });
  }

  function handleGuestNameChange(eventId: string, index: number, name: string) {
    const current = [...(guestInputs[eventId] || [])];
    current[index] = name;
    setGuestInputs({
      ...guestInputs,
      [eventId]: current,
    });
  }

  async function handleBookingSubmit(event: FormEvent<HTMLFormElement>, eventItem: MemberEvent) {
    event.preventDefault();
    setActionPending(true);

    const rawGuests = guestInputs[eventItem.id] || [];
    const guests = rawGuests.map((g) => g.trim()).filter(Boolean);

    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("create_event_booking", {
        p_event_id: eventItem.id,
        p_guest_names: guests,
      });

      if (error) throw new Error(error.message);

      // Clear inputs for this event
      setGuestInputs({ ...guestInputs, [eventItem.id]: [] });
      const latest = await reloadData();
      const created = latest.find((booking) => booking.event_id === eventItem.id && (booking.status === "pending_payment" || booking.status === "confirmed"));
      const confirmed = created?.status === "confirmed";
      setActiveTab(confirmed ? "confirmed" : "pending_payment");
      setBookingPage(1);
      notify(confirmed ? "Booking confirmed. You can see it in My Bookings." : "Places reserved for 15 minutes. Complete payment in My Bookings to confirm your booking.", "success", 8000);
      showMyBookings();
    } catch (err) {
      notify(err instanceof Error ? err.message : "We could not complete your booking.", "error");
    } finally {
      setActionPending(false);
    }
  }

  async function handleCancelBooking(bookingId: string) {
    setActionPending(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("cancel_event_booking", {
        p_booking_id: bookingId,
      });

      if (error) throw new Error(error.message);

      notify(
        data === "refund_pending"
          ? "Booking cancelled. Refund request is pending."
          : "Booking cancelled successfully.",
        data === "refund_pending" ? "warning" : "success"
      );
      await reloadData();
      setCancelTarget(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to cancel booking.", "error");
    } finally {
      setActionPending(false);
    }
  }

  async function handlePayment(booking: MyEventBooking) {
    setActionPending(true);
    try {
      const completed = await startRazorpayPayment({
        purpose: "event",
        bookingId: booking.booking_id,
        onStatus: (status) => { if (/verified successfully/i.test(status)) notify(status, "success"); },
      });
      if (completed) {
        await reloadData();
        setActiveTab("confirmed");
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : "We could not complete the payment.", "error");
    } finally {
      setActionPending(false);
    }
  }

  useEffect(() => {
    if (initialError) notify(`Events could not be loaded: ${initialError}`, "error");
    // Page-load error is reported once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let active = true;
    async function recoverAndExpire() {
      try {
        for (const booking of initialBookings) {
          if (booking.status === "pending_payment" && await reconcilePayment("event", booking.booking_id)) {
            if (active) notify("A captured event payment was recovered and confirmed.", "success");
            break;
          }
        }
        const supabase = createClient();
        const { data, error } = await supabase.rpc("expire_my_event_reservations");
        if (error) throw new Error(error.message);
        if (active && (data || initialBookings.some((item) => item.status === "pending_payment"))) {
          await reloadData();
        }
      } catch (error) {
        if (active) notify(error instanceof Error ? error.message : "Bookings could not be refreshed.", "error");
      }
    }
    void recoverAndExpire();
    return () => { active = false; };
    // Initial reconciliation should run once when the page mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Filtered bookings
  const confirmedBookings = bookings.filter((b) => b.status === "confirmed");
  const pendingBookings = bookings.filter((b) => b.status === "pending_payment");
  const cancelledBookings = bookings.filter((b) => b.status === "cancelled");

  const visibleBookings =
    activeTab === "confirmed"
      ? confirmedBookings
      : activeTab === "pending_payment"
      ? pendingBookings
      : cancelledBookings;
  const bookingPages = Math.max(1, Math.ceil(visibleBookings.length / pageSize));
  const pagedBookings = useMemo(
    () => visibleBookings.slice((bookingPage - 1) * pageSize, bookingPage * pageSize),
    [visibleBookings, bookingPage]
  );

  const eventSearch = eventQuery.trim().toLowerCase();
  const matchingEvents = useMemo(
    () => eventSearch ? events.filter((item) => [item.title, item.venue, item.description].some((value) => value?.toLowerCase().includes(eventSearch))) : events,
    [events, eventSearch]
  );
  const eventPages = Math.max(1, Math.ceil(matchingEvents.length / eventPageSize));
  const currentEventPage = Math.min(eventPage, eventPages);
  const pagedEvents = matchingEvents.slice((currentEventPage - 1) * eventPageSize, currentEventPage * eventPageSize);

  function changeEventPage(page: number) {
    setEventPage(page);
    document.querySelector(".member-event-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function selectTab(tab: "confirmed" | "pending_payment" | "cancelled") {
    setActiveTab(tab);
    setBookingPage(1);
  }

  return (
    <div>

      <div className="event-booking-layout">
        {/* Main Events Catalogue */}
        <div className="member-event-list">
          {events.length > 1 && (
            <label className="member-event-search">
              <span>Search events</span>
              <input type="search" placeholder="Search by event name, venue or description" value={eventQuery} onChange={(change) => { setEventQuery(change.target.value); setEventPage(1); }} />
            </label>
          )}
          {events.length === 0 ? (
            <p className="benefits-empty">No upcoming experiences are scheduled at this time.</p>
          ) : matchingEvents.length === 0 ? (
            <p className="benefits-empty">No upcoming events match “{eventQuery.trim()}”.</p>
          ) : (
            pagedEvents.map((eventItem) => {
              const guests = guestInputs[eventItem.id] || [];
              const seats = 1 + guests.length;
              const totalAmount =
                eventItem.pricing_model === "fixed_booking"
                  ? eventItem.price_paise
                  : eventItem.price_paise * seats;

              const isFull = eventItem.seats_available < 1;
              const guestLimit = eventItem.max_guests_per_member;
              const canAddGuests = guestLimit > 0 && guests.length < Math.min(guestLimit, eventItem.seats_available - 1);

              return (
                <article className="member-event-card" key={eventItem.id}>
                  <p className="eyebrow compact">{formatDate(eventItem.starts_at)}</p>
                  {eventItem.audience === "founding_members" && <span className="status-pill">Founding Members only</span>}
                  <h2>{eventItem.title}</h2>
                  <h3>{eventItem.venue}</h3>
                  <p>{eventItem.description}</p>

                  <div className="event-facts">
                    <span>
                      <small>Available Places</small>
                      <strong>
                        {eventItem.seats_available} of {eventItem.capacity}
                      </strong>
                    </span>
                    <span>
                      <small>Price</small>
                      <strong>
                        {formatRupees(eventItem.price_paise)}{" "}
                        {eventItem.pricing_model === "fixed_booking" ? "per booking" : "per attendee"}
                      </strong>
                    </span>
                    <span>
                      <small>Attendance</small>
                      <strong>
                        {guestLimit === 0
                          ? "Member only"
                          : `Up to ${guestLimit} ${guestLimit === 1 ? "guest" : "guests"}`}
                      </strong>
                    </span>
                    <span>
                      <small>Booking Cutoff</small>
                      <strong>{formatDate(eventItem.booking_closes_at)}</strong>
                    </span>
                  </div>

                  {/* Booking Form */}
                  {!eventItem.can_book ? <p className="access-message">Booking is reserved for Founding Members.</p> : <form
                    className="event-reserve-form"
                    onSubmit={(e) => handleBookingSubmit(e, eventItem)}
                  >
                    <div className="event-guest-control">
                      <div className="event-party-summary">
                        <strong>
                          {guests.length === 0
                            ? "Member only"
                            : `Member + ${guests.length} ${guests.length === 1 ? "guest" : "guests"}`}
                        </strong>
                        <span>Total {formatRupees(totalAmount)}</span>
                      </div>

                      {/* Dynamic Guest Name Rows */}
                      {guests.length > 0 && (
                        <div className="event-guest-list">
                          {guests.map((guestName, index) => (
                            <div className="event-guest-row" key={index}>
                              <label>
                                Guest {index + 1} Name
                                <input
                                  type="text"
                                  placeholder="Full legal name"
                                  required
                                  maxLength={100}
                                  value={guestName}
                                  onChange={(e) =>
                                    handleGuestNameChange(eventItem.id, index, e.target.value)
                                  }
                                />
                              </label>
                              <button
                                className="text-button danger-text"
                                type="button"
                                onClick={() => handleRemoveGuest(eventItem.id, index)}
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {canAddGuests && (
                        <button
                          className="text-button guest-add"
                          type="button"
                          onClick={() =>
                            handleAddGuest(eventItem.id, guestLimit, eventItem.seats_available)
                          }
                        >
                          + Add guest
                        </button>
                      )}
                    </div>

                    <button
                      className="button button-primary"
                      type="submit"
                      disabled={actionPending || isFull}
                    >
                      {isFull ? "Event Full" : actionPending ? "Reserving…" : "Reserve Booking"}
                    </button>
                  </form>}
                </article>
              );
            })
          )}
          {eventPages > 1 && (
            <nav className="booking-pagination" aria-label="Event pages">
              <button className="text-button" type="button" disabled={currentEventPage === 1} onClick={() => changeEventPage(currentEventPage - 1)}>Previous</button>
              <span>Page {currentEventPage} of {eventPages}</span>
              <button className="text-button" type="button" disabled={currentEventPage === eventPages} onClick={() => changeEventPage(currentEventPage + 1)}>Next</button>
            </nav>
          )}
        </div>

        {/* My Bookings Sidebar */}
        <aside ref={bookingsRef} className="my-bookings-panel">
          <h2>My Bookings</h2>

          <div className="booking-filters">
            <button
              className={`booking-filter ${activeTab === "confirmed" ? "active" : ""}`}
              type="button"
              onClick={() => selectTab("confirmed")}
            >
              Confirmed ({confirmedBookings.length})
            </button>
            <button
              className={`booking-filter ${activeTab === "pending_payment" ? "active" : ""}`}
              type="button"
              onClick={() => selectTab("pending_payment")}
            >
              Pending ({pendingBookings.length})
            </button>
            <button
              className={`booking-filter ${activeTab === "cancelled" ? "active" : ""}`}
              type="button"
              onClick={() => selectTab("cancelled")}
            >
              Cancelled ({cancelledBookings.length})
            </button>
          </div>

          <div className="my-bookings">
            {visibleBookings.length === 0 ? (
              <p className="benefits-empty" style={{ margin: 0 }}>
                No {activeTab.replace("_", " ")} bookings.
              </p>
            ) : (
              pagedBookings.map((booking) => (
                <article className="my-booking-card" key={booking.booking_id}>
                  <h3>{booking.title}</h3>
                  <p>
                    {formatDate(booking.starts_at)} · {booking.seats}{" "}
                    {booking.seats === 1 ? "place" : "places"}
                  </p>
                  {booking.guest_names && booking.guest_names.length > 0 && (
                    <p style={{ color: "var(--muted-dark)", fontSize: "11px" }}>
                      Guests: {booking.guest_names.join(", ")}
                    </p>
                  )}
                  <div className="booking-card-footer">
                    <span className="status-pill">
                      {`${booking.status === "cancelled" && booking.cancelled_by === "club" ? "Cancelled by One Club" : booking.status.replace("_", " ")} · ${booking.booking_source === "complimentary" ? "Complimentary" : booking.payment_status.replace("_", " ")}`}
                    </span>
                    {booking.can_cancel && (
                      <div className="booking-card-actions">
                        <button className="text-button danger-text" type="button" disabled={actionPending} onClick={() => setCancelTarget(booking)}>
                          Cancel booking
                        </button>
                      </div>
                    )}
                  </div>
                  {booking.status === "pending_payment" && booking.booking_source === "member_payment" &&
                    booking.reservation_expires_at && new Date(booking.reservation_expires_at) > new Date() && (
                    <button className="button button-primary booking-pay" type="button" disabled={actionPending} onClick={() => handlePayment(booking)}>
                      Pay {formatRupees(booking.amount_paise)}
                    </button>
                  )}
                </article>
              ))
            )}
          </div>
          {bookingPages > 1 && (
            <nav className="booking-pagination" aria-label="Booking pages">
              <button className="text-button" type="button" disabled={bookingPage === 1} onClick={() => setBookingPage((page) => page - 1)}>Previous</button>
              <span>Page {bookingPage} of {bookingPages}</span>
              <button className="text-button" type="button" disabled={bookingPage === bookingPages} onClick={() => setBookingPage((page) => page + 1)}>Next</button>
            </nav>
          )}
        </aside>
      </div>
      <ConfirmationDialog
        open={Boolean(cancelTarget)}
        title="Cancel this event booking?"
        confirmLabel="Cancel booking"
        cancelLabel="Keep booking"
        pendingLabel="Cancelling…"
        pending={actionPending}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => cancelTarget && handleCancelBooking(cancelTarget.booking_id)}
      >
        <p>{cancelTarget?.title}</p>
        <p>A paid booking may require an administrator to process its refund. This action cannot be reversed from the member portal.</p>
      </ConfirmationDialog>
    </div>
  );
}


