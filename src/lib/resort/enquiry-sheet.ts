/**
 * Server-side helpers for the resort's enquiry forms. No Supabase: each enquiry is appended to a
 * Google Sheet by a Google Apps Script web app (`docs/resort-enquiries-apps-script.js`), one tab per
 * kind. Worker secrets: RESORT_ENQUIRY_SHEET_URL (the web app's /exec URL) and RESORT_ENQUIRY_SHEET_SECRET.
 * Only import this from server actions.
 */

export type ResortEnquiryState = { status: "idle" | "success" | "error"; message: string; id: number };
export type EnquiryKind = "stay" | "venue" | "dayout";

export const DAY_MS = 24 * 60 * 60 * 1000;

export function text(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

export function failed(message: string): ResortEnquiryState {
  return { status: "error", message, id: Date.now() };
}

export function succeeded(message: string): ResortEnquiryState {
  return { status: "success", message, id: Date.now() };
}

/** Today's date in India, as a UTC-midnight Date. */
export function todayInIndia() {
  return parseDate(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date())) as Date;
}

/** Parses YYYY-MM-DD into a UTC-midnight Date, or null. */
export function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

export function wholeNumber(value: string, min: number, max: number) {
  if (!/^\d{1,5}$/.test(value)) return null;
  const number = Number(value);
  return number >= min && number <= max ? number : null;
}

/** True when a bot filled in the hidden "website" field. */
export function isHoneypotFilled(formData: FormData) {
  return Boolean(text(formData, "website"));
}

/** Name, email and phone, validated; or an error message. */
export function readContact(formData: FormData): { name: string; email: string; phone: string } | { error: string } {
  const name = text(formData, "name");
  const email = text(formData, "email").toLowerCase();
  const phone = text(formData, "phone");
  if (name.length < 2 || name.length > 100) return { error: "Please enter your full name." };
  if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Please enter a valid email address." };
  if (phone.length > 25 || !/^\d{7,15}$/.test(phone.replace(/[\s()+-]/g, ""))) return { error: "Please enter a valid phone number." };
  return { name, email, phone };
}

export function firstName(name: string) {
  return name.split(/\s+/)[0];
}

/** Appends the enquiry to its tab of the Google Sheet. Returns false (and logs) on any failure. */
export async function sendToSheet(kind: EnquiryKind, fields: Record<string, string | number>) {
  const url = process.env.RESORT_ENQUIRY_SHEET_URL;
  const secret = process.env.RESORT_ENQUIRY_SHEET_SECRET;
  if (!url || !secret) {
    console.error("Resort enquiry: RESORT_ENQUIRY_SHEET_URL or RESORT_ENQUIRY_SHEET_SECRET is not set.");
    return false;
  }

  const receivedAt = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date());

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, kind, receivedAt, ...fields }),
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
    });
    const result = (await response.json().catch(() => null)) as { ok?: boolean } | null;
    if (!response.ok || !result?.ok) throw new Error(`Sheet responded ${response.status}`);
    return true;
  } catch (error) {
    console.error(`Resort ${kind} enquiry could not be saved:`, error);
    return false;
  }
}
