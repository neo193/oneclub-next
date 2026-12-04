"use server";

import {
  DAY_MS, failed, firstName, isHoneypotFilled, parseDate, readContact, sendToSheet, succeeded, text, todayInIndia, wholeNumber,
  type ResortEnquiryState,
} from "@/lib/resort/enquiry-sheet";

const MAX_NIGHTS = 30;
const MAX_DAYS_AHEAD = 365;

/** Stay enquiry from /enquire → "Enquiries" tab of the Google Sheet. */
export async function submitResortEnquiry(_state: ResortEnquiryState, formData: FormData): Promise<ResortEnquiryState> {
  if (isHoneypotFilled(formData)) return succeeded("Thank you. We have your enquiry and will be in touch shortly.");

  const contact = readContact(formData);
  if ("error" in contact) return failed(contact.error);

  const checkInValue = text(formData, "checkIn");
  const checkOutValue = text(formData, "checkOut");
  const checkIn = parseDate(checkInValue);
  const checkOut = parseDate(checkOutValue);
  const today = todayInIndia();
  if (!checkIn || !checkOut) return failed("Please choose your check-in and check-out dates.");
  if (checkIn < today) return failed("Check-in can't be in the past.");
  if (checkIn.getTime() - today.getTime() > MAX_DAYS_AHEAD * DAY_MS) return failed("We take enquiries up to a year ahead. Please choose an earlier check-in date.");
  const nights = Math.round((checkOut.getTime() - checkIn.getTime()) / DAY_MS);
  if (nights < 1) return failed("Check-out must be after check-in.");
  if (nights > MAX_NIGHTS) return failed(`For stays longer than ${MAX_NIGHTS} nights, please mention it in your message and choose the first ${MAX_NIGHTS} nights.`);

  const adults = wholeNumber(text(formData, "adults"), 1, 20);
  if (adults === null) return failed("Please enter the number of adults (1 to 20).");
  const children = wholeNumber(text(formData, "children") || "0", 0, 20);
  if (children === null) return failed("Please enter the number of children (0 to 20).");
  const message = text(formData, "message");
  if (message.length > 2000) return failed("Please keep your message under 2,000 characters.");

  const saved = await sendToSheet("stay", { ...contact, checkIn: checkInValue, checkOut: checkOutValue, nights, adults, children, message });
  if (!saved) return failed("Your enquiry could not be sent. Please try again in a moment.");
  return succeeded(`Thank you, ${firstName(contact.name)}. We have your enquiry and will be in touch shortly.`);
}
