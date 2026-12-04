"use client";

import { useActionState, useEffect, useRef } from "react";
import { submitVenueEnquiry } from "@/app/(resort)/resort/celebrations/actions";
import { useToast } from "@/components/ui/toast-provider";
import type { ResortEnquiryState } from "@/lib/resort/enquiry-sheet";
import { VENUE_OCCASIONS } from "@/lib/resort/venue";
import { persistent } from "@/lib/utils/toast";

const initialState: ResortEnquiryState = { status: "idle", message: "", id: 0 };

export function ResortVenueForm() {
  const [state, formAction, pending] = useActionState(submitVenueEnquiry, initialState);
  const { notify } = useToast();
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === "success") {
      notify(state.message, "success", persistent);
      formRef.current?.reset();
    } else if (state.status === "error") {
      notify(state.message, "error");
    }
  }, [notify, state]);

  return (
    <form ref={formRef} className="resort-form" action={formAction}>
      <div className="resort-form-grid">
        <label className="resort-field resort-field-wide">
          <span>Full name</span>
          <input name="name" autoComplete="name" required minLength={2} maxLength={100} />
        </label>
        <label className="resort-field">
          <span>Email</span>
          <input name="email" type="email" autoComplete="email" required maxLength={200} />
        </label>
        <label className="resort-field">
          <span>Phone</span>
          <input name="phone" type="tel" autoComplete="tel" required maxLength={25} placeholder="+91" />
        </label>
        <label className="resort-field">
          <span>Occasion</span>
          <select name="occasion" required defaultValue="">
            <option value="" disabled>Select an occasion…</option>
            {VENUE_OCCASIONS.map((occasion) => <option key={occasion} value={occasion}>{occasion}</option>)}
          </select>
        </label>
        <label className="resort-field">
          <span>Expected guests</span>
          <input name="guests" type="number" inputMode="numeric" min={1} max={5000} required />
        </label>
        <label className="resort-field">
          <span>Preferred date</span>
          <input name="eventDate" type="date" required />
        </label>
        <label className="resort-field">
          <span>Alternative date <small>(optional)</small></span>
          <input name="alternativeDate" type="date" />
        </label>
        <label className="resort-field resort-field-wide">
          <span>Tell us about your celebration <small>(optional)</small></span>
          <textarea name="message" rows={5} maxLength={2000} />
        </label>
        {/* Honeypot for bots; hidden from people and screen readers. */}
        <label className="resort-honeypot" aria-hidden="true">
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <p className="resort-form-note">We use these details only to reply to your enquiry.</p>
      <button className="resort-button" type="submit" disabled={pending}>{pending ? "Sending…" : "Send venue enquiry"}</button>
    </form>
  );
}
