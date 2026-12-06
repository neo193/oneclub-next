"use client";

import { useRef, useState } from "react";
import { ResortDayVisitForm } from "@/components/resort/resort-day-visit-form";
import { ResortEnquiryForm } from "@/components/resort/resort-enquiry-form";
import { ResortVenueForm } from "@/components/resort/resort-venue-form";
import { ENQUIRY_TYPES, type EnquiryType } from "@/lib/resort/enquiry-types";

/**
 * The "Enquire now" page: the visitor picks what the enquiry is about and the matching form appears below.
 * These are the same forms as on the Stay, Celebrations and Activities pages, so each still lands in its own tab of
 * the enquiries sheet. The choice is kept in the address (?type=stay|venue|day) for refresh, back and direct links.
 */
export function ResortEnquiryChooser({ initialType }: { initialType: EnquiryType | null }) {
  const [type, setType] = useState<EnquiryType | null>(initialType);
  const formRef = useRef<HTMLDivElement>(null);
  const chosen = ENQUIRY_TYPES.find((option) => option.value === type);

  function choose(next: EnquiryType) {
    setType(next);
    const url = new URL(window.location.href);
    url.searchParams.set("type", next);
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
    // On narrow screens the form starts below the options; bring it into view once it has rendered.
    requestAnimationFrame(() => {
      const form = formRef.current;
      if (form && form.getBoundingClientRect().top > window.innerHeight * 0.6) {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        form.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      }
    });
  }

  return <>
    <fieldset className="resort-choice">
      <legend>What would you like to enquire about?</legend>
      <div className="resort-choice-grid">
        {ENQUIRY_TYPES.map((option) => (
          <label className="resort-choice-option" key={option.value}>
            <input type="radio" name="enquiry-type" value={option.value} checked={type === option.value} onChange={() => choose(option.value)} />
            <strong>{option.label}</strong>
            <span>{option.description}</span>
          </label>
        ))}
      </div>
    </fieldset>

    {chosen ? (
      <div className="resort-choice-form" ref={formRef} key={chosen.value}>
        <div className="resort-enquire-head">
          <p className="resort-eyebrow">{chosen.eyebrow}</p>
          <h2>{chosen.heading}</h2>
        </div>
        {chosen.value === "stay" ? <ResortEnquiryForm /> : chosen.value === "venue" ? <ResortVenueForm /> : <ResortDayVisitForm />}
      </div>
    ) : (
      <p className="resort-choice-hint">Choose one of the options above and the right form will appear here.</p>
    )}
  </>;
}
