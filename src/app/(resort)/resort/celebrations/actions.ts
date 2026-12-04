"use server";

import {
  DAY_MS, failed, firstName, isHoneypotFilled, parseDate, readContact, sendToSheet, succeeded, text, todayInIndia, wholeNumber,
  type ResortEnquiryState,
} from "@/lib/resort/enquiry-sheet";
import { VENUE_OCCASIONS } from "@/lib/resort/venue";

const MAX_DAYS_AHEAD = 2 * 365;
const MAX_GUESTS = 5000;

function readEventDate(value: string, label: string, today: Date) {
  const date = parseDate(value);
  if (!date) return { error: `Please choose a valid ${label}.` };
  if (date < today) return { error: `The ${label} can't be in the past.` };
  if (date.getTime() - today.getTime() > MAX_DAYS_AHEAD * DAY_MS) return { error: `We take venue enquiries up to two years ahead. Please choose an earlier ${label}.` };
  return { date };
}

/** Venue enquiry from /celebrations → "Venue enquiries" tab of the Google Sheet. */
export async function submitVenueEnquiry(_state: ResortEnquiryState, formData: FormData): Promise<ResortEnquiryState> {
  if (isHoneypotFilled(formData)) return succeeded("Thank you. We have your enquiry and will be in touch shortly.");

  const contact = readContact(formData);
  if ("error" in contact) return failed(contact.error);

  const occasion = text(formData, "occasion");
  if (!(VENUE_OCCASIONS as readonly string[]).includes(occasion)) return failed("Please choose the occasion.");

  const today = todayInIndia();
  const eventDate = text(formData, "eventDate");
  const preferred = readEventDate(eventDate, "preferred date", today);
  if ("error" in preferred) return failed(preferred.error as string);
  const alternativeDate = text(formData, "alternativeDate");
  if (alternativeDate) {
    const alternative = readEventDate(alternativeDate, "alternative date", today);
    if ("error" in alternative) return failed(alternative.error as string);
  }

  const guests = wholeNumber(text(formData, "guests"), 1, MAX_GUESTS);
  if (guests === null) return failed("Please enter the number of guests you expect.");
  const message = text(formData, "message");
  if (message.length > 2000) return failed("Please keep your message under 2,000 characters.");

  const saved = await sendToSheet("venue", { ...contact, occasion, eventDate, alternativeDate, guests, message });
  if (!saved) return failed("Your enquiry could not be sent. Please try again in a moment.");
  return succeeded(`Thank you, ${firstName(contact.name)}. We have your venue enquiry and will be in touch shortly.`);
}
