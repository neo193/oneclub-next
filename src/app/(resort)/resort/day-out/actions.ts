"use server";

import { DAY_OUT_PACKAGES, LARGE_GROUP_LIMIT, SALES_EMAIL, SALES_PHONE_DISPLAY } from "@/lib/resort/day-out";
import {
  DAY_MS, failed, firstName, isHoneypotFilled, parseDate, readContact, sendToSheet, succeeded, text, todayInIndia, wholeNumber,
  type ResortEnquiryState,
} from "@/lib/resort/enquiry-sheet";

const MAX_DAYS_AHEAD = 365;

function readVisitDate(value: string, label: string, today: Date) {
  const date = parseDate(value);
  if (!date) return `Please choose a valid ${label}.`;
  if (date < today) return `The ${label} can't be in the past.`;
  if (date.getTime() - today.getTime() > MAX_DAYS_AHEAD * DAY_MS) return `We take day-out enquiries up to a year ahead. Please choose an earlier ${label}.`;
  return null;
}

/** Day-out enquiry from /day-out (and /enquire?type=day) → "Day out" tab of the Google Sheet. */
export async function submitDayOutEnquiry(_state: ResortEnquiryState, formData: FormData): Promise<ResortEnquiryState> {
  if (isHoneypotFilled(formData)) return succeeded("Thank you. We have your enquiry and will be in touch shortly.");

  // Counts and the estimate are worked out here from the package list, never taken from the browser.
  const counts: Record<string, number> = {};
  for (const pkg of DAY_OUT_PACKAGES) {
    const count = wholeNumber(text(formData, pkg.id) || "0", 0, LARGE_GROUP_LIMIT);
    if (count === null) return failed(`Please enter a number from 0 to ${LARGE_GROUP_LIMIT} for ${pkg.name}.`);
    counts[pkg.id] = count;
  }
  const people = DAY_OUT_PACKAGES.reduce((sum, pkg) => sum + counts[pkg.id], 0);
  if (people === 0) return failed("Please choose how many people would like each package.");
  if (people > LARGE_GROUP_LIMIT) {
    return failed(`For groups of more than ${LARGE_GROUP_LIMIT}, please contact our team at ${SALES_EMAIL} or ${SALES_PHONE_DISPLAY}.`);
  }
  const estimate = DAY_OUT_PACKAGES.reduce((sum, pkg) => sum + counts[pkg.id] * pkg.pricePerPerson, 0);

  const today = todayInIndia();
  const visitDate = text(formData, "visitDate");
  const visitError = readVisitDate(visitDate, "visit date", today);
  if (visitError) return failed(visitError);
  const alternativeDate = text(formData, "alternativeDate");
  if (alternativeDate) {
    const alternativeError = readVisitDate(alternativeDate, "alternative date", today);
    if (alternativeError) return failed(alternativeError);
  }

  const contact = readContact(formData);
  if ("error" in contact) return failed(contact.error);

  const message = text(formData, "message");
  if (message.length > 2000) return failed("Please keep your message under 2,000 characters.");

  const saved = await sendToSheet("dayout", { ...contact, visitDate, alternativeDate, ...counts, people, estimate, message });
  if (!saved) return failed("Your enquiry could not be sent. Please try again in a moment.");
  return succeeded(`Thank you, ${firstName(contact.name)}. We have your day-out enquiry and will be in touch to confirm availability.`);
}
