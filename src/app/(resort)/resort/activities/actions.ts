"use server";

import {
  DAY_MS, failed, firstName, isHoneypotFilled, parseDate, readContact, sendToSheet, succeeded, text, todayInIndia, wholeNumber,
  type ResortEnquiryState,
} from "@/lib/resort/enquiry-sheet";
import { DAY_VISIT_OPTIONS } from "@/lib/resort/activities";

const MAX_DAYS_AHEAD = 365;
const MAX_PEOPLE = 200;

function readVisitDate(value: string, label: string, today: Date) {
  const date = parseDate(value);
  if (!date) return `Please choose a valid ${label}.`;
  if (date < today) return `The ${label} can't be in the past.`;
  if (date.getTime() - today.getTime() > MAX_DAYS_AHEAD * DAY_MS) return `We take day-visit enquiries up to a year ahead. Please choose an earlier ${label}.`;
  return null;
}

/** Day-visit enquiry from /activities → "Day visits" tab of the Google Sheet. */
export async function submitDayVisitEnquiry(_state: ResortEnquiryState, formData: FormData): Promise<ResortEnquiryState> {
  if (isHoneypotFilled(formData)) return succeeded("Thank you. We have your enquiry and will be in touch shortly.");

  const contact = readContact(formData);
  if ("error" in contact) return failed(contact.error);

  const today = todayInIndia();
  const visitDate = text(formData, "visitDate");
  const visitError = readVisitDate(visitDate, "visit date", today);
  if (visitError) return failed(visitError);
  const alternativeDate = text(formData, "alternativeDate");
  if (alternativeDate) {
    const alternativeError = readVisitDate(alternativeDate, "alternative date", today);
    if (alternativeError) return failed(alternativeError);
  }

  const adults = wholeNumber(text(formData, "adults"), 1, MAX_PEOPLE);
  if (adults === null) return failed(`Please enter the number of adults (1 to ${MAX_PEOPLE}).`);
  const children = wholeNumber(text(formData, "children") || "0", 0, MAX_PEOPLE);
  if (children === null) return failed(`Please enter the number of children (0 to ${MAX_PEOPLE}).`);

  const chosen = formData.getAll("activities").map(String);
  const activities = DAY_VISIT_OPTIONS.filter((option) => chosen.includes(option));
  if (activities.length === 0) return failed("Please tick at least one activity for your visit.");

  const message = text(formData, "message");
  if (message.length > 2000) return failed("Please keep your message under 2,000 characters.");

  const saved = await sendToSheet("day", { ...contact, visitDate, alternativeDate, adults, children, activities: activities.join(", "), message });
  if (!saved) return failed("Your enquiry could not be sent. Please try again in a moment.");
  return succeeded(`Thank you, ${firstName(contact.name)}. We have your day-visit enquiry and will be in touch shortly.`);
}
