"use server";

/**
 * Resort stay enquiries. No Supabase: each enquiry is appended to a Google Sheet by a Google Apps
 * Script web app (`docs/resort-enquiries-apps-script.js`). Worker secrets on `oneclub-next`:
 * RESORT_ENQUIRY_SHEET_URL (the web app's /exec URL) and RESORT_ENQUIRY_SHEET_SECRET.
 */

export type ResortEnquiryState = { status: "idle" | "success" | "error"; message: string; id: number };

const MAX_NIGHTS = 30;
const MAX_DAYS_AHEAD = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

function text(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

function fail(message: string): ResortEnquiryState {
  return { status: "error", message, id: Date.now() };
}

/** Today's date in India as YYYY-MM-DD. */
function todayInIndia() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

function wholeNumber(value: string, min: number, max: number) {
  if (!/^\d{1,2}$/.test(value)) return null;
  const number = Number(value);
  return number >= min && number <= max ? number : null;
}

export async function submitResortEnquiry(_state: ResortEnquiryState, formData: FormData): Promise<ResortEnquiryState> {
  // Honeypot: people never see this field, simple bots fill it in. Pretend it worked.
  if (text(formData, "website")) {
    return { status: "success", message: "Thank you. We have your enquiry and will be in touch shortly.", id: Date.now() };
  }

  const name = text(formData, "name");
  const email = text(formData, "email").toLowerCase();
  const phone = text(formData, "phone");
  const checkInValue = text(formData, "checkIn");
  const checkOutValue = text(formData, "checkOut");
  const message = text(formData, "message");

  if (name.length < 2 || name.length > 100) return fail("Please enter your full name.");
  if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Please enter a valid email address.");
  const phoneDigits = phone.replace(/[\s()+-]/g, "");
  if (!/^\d{7,15}$/.test(phoneDigits) || phone.length > 25) return fail("Please enter a valid phone number.");

  const checkIn = parseDate(checkInValue);
  const checkOut = parseDate(checkOutValue);
  const today = parseDate(todayInIndia());
  if (!checkIn || !checkOut || !today) return fail("Please choose your check-in and check-out dates.");
  if (checkIn < today) return fail("Check-in can't be in the past.");
  if (checkIn.getTime() - today.getTime() > MAX_DAYS_AHEAD * DAY_MS) return fail("We take enquiries up to a year ahead. Please choose an earlier check-in date.");
  const nights = Math.round((checkOut.getTime() - checkIn.getTime()) / DAY_MS);
  if (nights < 1) return fail("Check-out must be after check-in.");
  if (nights > MAX_NIGHTS) return fail(`For stays longer than ${MAX_NIGHTS} nights, please mention it in your message and choose the first ${MAX_NIGHTS} nights.`);

  const adults = wholeNumber(text(formData, "adults"), 1, 20);
  if (adults === null) return fail("Please enter the number of adults (1 to 20).");
  const children = wholeNumber(text(formData, "children") || "0", 0, 20);
  if (children === null) return fail("Please enter the number of children (0 to 20).");
  if (message.length > 2000) return fail("Please keep your message under 2,000 characters.");

  const url = process.env.RESORT_ENQUIRY_SHEET_URL;
  const secret = process.env.RESORT_ENQUIRY_SHEET_SECRET;
  if (!url || !secret) {
    console.error("Resort enquiry: RESORT_ENQUIRY_SHEET_URL or RESORT_ENQUIRY_SHEET_SECRET is not set.");
    return fail("Enquiries can't be sent right now. Please try again a little later.");
  }

  const receivedAt = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date());

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, receivedAt, name, email, phone, checkIn: checkInValue, checkOut: checkOutValue, nights, adults, children, message }),
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
    });
    const result = (await response.json().catch(() => null)) as { ok?: boolean } | null;
    if (!response.ok || !result?.ok) throw new Error(`Sheet responded ${response.status}`);
  } catch (error) {
    console.error("Resort enquiry could not be saved:", error);
    return fail("Your enquiry could not be sent. Please try again in a moment.");
  }

  return { status: "success", message: `Thank you, ${name.split(" ")[0]}. We have your enquiry and will be in touch shortly.`, id: Date.now() };
}
