"use client";

import { useActionState, useEffect, useRef } from "react";
import { submitDayVisitEnquiry } from "@/app/(resort)/resort/activities/actions";
import { useToast } from "@/components/ui/toast-provider";
import { DAY_VISIT_OPTIONS } from "@/lib/resort/activities";
import type { ResortEnquiryState } from "@/lib/resort/enquiry-sheet";
import { persistent } from "@/lib/utils/toast";

const initialState: ResortEnquiryState = { status: "idle", message: "", id: 0 };

export function ResortDayVisitForm() {
  const [state, formAction, pending] = useActionState(submitDayVisitEnquiry, initialState);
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
        <fieldset className="resort-checks resort-field-wide">
          <legend>Add activities <small>(optional)</small></legend>
          <p className="resort-checks-note">Meals, pool access and rain dance access are included with every visit.</p>
          {DAY_VISIT_OPTIONS.map((option) => (
            <label key={option}>
              <input type="checkbox" name="activities" value={option} />
              <span>{option}</span>
            </label>
          ))}
        </fieldset>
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
          <span>Visit date</span>
          <input name="visitDate" type="date" required />
        </label>
        <label className="resort-field">
          <span>Alternative date <small>(optional)</small></span>
          <input name="alternativeDate" type="date" />
        </label>
        <label className="resort-field">
          <span>Adults</span>
          <input name="adults" type="number" inputMode="numeric" min={1} max={200} defaultValue={2} required />
        </label>
        <label className="resort-field">
          <span>Children</span>
          <input name="children" type="number" inputMode="numeric" min={0} max={200} defaultValue={0} />
        </label>
        <label className="resort-field resort-field-wide">
          <span>Anything we should know <small>(optional)</small></span>
          <textarea name="message" rows={4} maxLength={2000} />
        </label>
        {/* Honeypot for bots; hidden from people and screen readers. */}
        <label className="resort-honeypot" aria-hidden="true">
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <p className="resort-form-note">We use these details only to reply to your enquiry.</p>
      <button className="resort-button" type="submit" disabled={pending}>{pending ? "Sending…" : "Send day-visit enquiry"}</button>
    </form>
  );
}
