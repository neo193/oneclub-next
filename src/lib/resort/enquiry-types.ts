/** The three kinds of resort enquiry offered on the "Enquire now" page (?type=…). */
export const ENQUIRY_TYPES = [
  { value: "stay", label: "A stay", description: "Nights in the villa, by the lake.", eyebrow: "Stay enquiry", heading: "Plan your stay." },
  { value: "venue", label: "A celebration", description: "The lakeside lawn for a wedding, birthday or other occasion.", eyebrow: "Venue enquiry", heading: "Tell us about your celebration." },
  { value: "day", label: "A day out", description: "A day-out package with meals and activities, home by night.", eyebrow: "Day out", heading: "Plan your day out." },
] as const;

export type EnquiryType = (typeof ENQUIRY_TYPES)[number]["value"];

export function parseEnquiryType(value: string | undefined): EnquiryType | null {
  return ENQUIRY_TYPES.some((option) => option.value === value) ? (value as EnquiryType) : null;
}
