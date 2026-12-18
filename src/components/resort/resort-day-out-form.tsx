"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { submitDayOutEnquiry } from "@/app/(resort)/resort/day-out/actions";
import { useToast } from "@/components/ui/toast-provider";
import {
  DAY_OUT_PACKAGES, formatRupees, LARGE_GROUP_LIMIT, SALES_EMAIL, SALES_PHONE_DISPLAY, SALES_PHONE_HREF, type DayOutPackage,
} from "@/lib/resort/day-out";
import type { ResortEnquiryState } from "@/lib/resort/enquiry-sheet";
import { persistent } from "@/lib/utils/toast";

const initialState: ResortEnquiryState = { status: "idle", message: "", id: 0 };
type Counts = Record<DayOutPackage["id"], number>;
const noOne = Object.fromEntries(DAY_OUT_PACKAGES.map((pkg) => [pkg.id, 0])) as Counts;

/**
 * Day-out enquiry: a count per package (all start at 0) with a running estimate, then the date and contact details.
 * The estimate is only shown to the visitor; the server action recalculates it from the counts.
 */
export function ResortDayOutForm() {
  const [state, formAction, pending] = useActionState(submitDayOutEnquiry, initialState);
  const { notify } = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const [counts, setCounts] = useState<Counts>(noOne);
  const [clearedFor, setClearedFor] = useState(0);

  // After a successful enquiry, start the counts again from 0 (adjusted during render, once per result).
  if (state.status === "success" && state.id !== clearedFor) {
    setClearedFor(state.id);
    setCounts(noOne);
  }

  useEffect(() => {
    if (state.status === "success") {
      notify(state.message, "success", persistent);
      formRef.current?.reset();
    } else if (state.status === "error") {
      notify(state.message, "error");
    }
  }, [notify, state]);

  const people = DAY_OUT_PACKAGES.reduce((sum, pkg) => sum + counts[pkg.id], 0);
  const total = DAY_OUT_PACKAGES.reduce((sum, pkg) => sum + counts[pkg.id] * pkg.pricePerPerson, 0);
  const tooMany = people > LARGE_GROUP_LIMIT;

  const setCount = (id: DayOutPackage["id"], value: number) =>
    setCounts((current) => ({ ...current, [id]: Math.max(0, Math.min(LARGE_GROUP_LIMIT + 1, Number.isFinite(value) ? Math.floor(value) : 0)) }));

  return (
    <form ref={formRef} className="resort-form" action={formAction}>
      <fieldset className="resort-counts">
        <legend>How many people for each package?</legend>
        {DAY_OUT_PACKAGES.map((pkg) => (
          <div className={`resort-count${counts[pkg.id] > 0 ? " is-chosen" : ""}`} key={pkg.id}>
            <label htmlFor={`count-${pkg.id}`}>
              <strong>{pkg.name}</strong>
              <span>{formatRupees(pkg.pricePerPerson)} per person</span>
            </label>
            <div className="resort-stepper">
              <button type="button" aria-label={`One fewer for ${pkg.name}`} disabled={counts[pkg.id] === 0} onClick={() => setCount(pkg.id, counts[pkg.id] - 1)}>−</button>
              <input
                id={`count-${pkg.id}`}
                name={pkg.id}
                type="number"
                inputMode="numeric"
                min={0}
                max={LARGE_GROUP_LIMIT}
                value={counts[pkg.id]}
                onChange={(event) => setCount(pkg.id, event.target.valueAsNumber)}
                onFocus={(event) => event.target.select()}
              />
              <button type="button" aria-label={`One more for ${pkg.name}`} disabled={people >= LARGE_GROUP_LIMIT + 1} onClick={() => setCount(pkg.id, counts[pkg.id] + 1)}>+</button>
            </div>
          </div>
        ))}
      </fieldset>

      <div className="resort-estimate" aria-live="polite">
        {tooMany ? (
          <p className="resort-estimate-large">
            For groups of more than {LARGE_GROUP_LIMIT}, please contact our team directly at{" "}
            <a href={`mailto:${SALES_EMAIL}`}>{SALES_EMAIL}</a> or <a href={SALES_PHONE_HREF}>{SALES_PHONE_DISPLAY}</a>.
          </p>
        ) : people === 0 ? (
          <p className="resort-estimate-empty">Add the number of people for each package to see your estimate.</p>
        ) : <>
          <ul>
            {DAY_OUT_PACKAGES.filter((pkg) => counts[pkg.id] > 0).map((pkg) => (
              <li key={pkg.id}>
                <span>{pkg.name} × {counts[pkg.id]}</span>
                <span>{formatRupees(counts[pkg.id] * pkg.pricePerPerson)}</span>
              </li>
            ))}
          </ul>
          <p className="resort-estimate-total">
            <span>Estimated total · {people} {people === 1 ? "person" : "people"}</span>
            <strong>{formatRupees(total)}</strong>
          </p>
          <p className="resort-estimate-note">Excluding GST. We will confirm the final amount with you.</p>
        </>}
      </div>

      <div className="resort-form-grid">
        <label className="resort-field">
          <span>Visit date</span>
          <input name="visitDate" type="date" required />
        </label>
        <label className="resort-field">
          <span>Alternative date <small>(optional)</small></span>
          <input name="alternativeDate" type="date" />
        </label>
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
        <label className="resort-field resort-field-wide">
          <span>Anything we should know <small>(optional)</small></span>
          <textarea name="message" rows={4} maxLength={2000} placeholder="Breakfast or dinner, the occasion, anyone with special needs…" />
        </label>
        {/* Honeypot for bots; hidden from people and screen readers. */}
        <label className="resort-honeypot" aria-hidden="true">
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <p className="resort-form-note">We use these details only to reply to your enquiry.</p>
      <button className="resort-button" type="submit" disabled={pending || tooMany}>{pending ? "Sending…" : "Send day-out enquiry"}</button>
    </form>
  );
}
