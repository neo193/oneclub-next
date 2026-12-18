/**
 * Day-out packages (owner, 2026-12-18), shared by the Day out page, its enquiry form and the form's server action.
 * Prices are per person in rupees, excluding GST. Each package includes everything in the one before it; `adds` lists
 * what is new in it. Package 3 is expected to gain more (a jet ski is being discussed) — add it here when confirmed.
 * Groups of more than LARGE_GROUP_LIMIT are sent to the sales contacts for a custom quote.
 */

export const DAY_OUT_MEALS = ["Welcome drink", "Buffet lunch, vegetarian and non-vegetarian", "Evening snacks and tea"] as const;

const BASE_ACTIVITIES = [
  "Indoor games in the game room",
  "Outdoor games: badminton, volleyball and cricket",
  "Swimming pool",
  "Rain dance",
  "Kayaking",
  "Rope activity",
  "Target shooting and archery",
];

export type DayOutPackage = {
  /** Form field name and Sheet key. Never change once live: past enquiries in the Sheet use it. */
  id: "package1" | "package2" | "package3";
  name: string;
  pricePerPerson: number;
  activities: string[];
  /** Activities this package adds to the one before it, highlighted on its card. */
  adds: string[];
};

const package2Adds = ["Zipline", "ATV", "Speedboat"];
const package3Adds = ["Pedal boat"];

export const DAY_OUT_PACKAGES: DayOutPackage[] = [
  { id: "package1", name: "Package 1", pricePerPerson: 1300, activities: BASE_ACTIVITIES, adds: [] },
  { id: "package2", name: "Package 2", pricePerPerson: 1800, activities: [...BASE_ACTIVITIES, ...package2Adds], adds: package2Adds },
  { id: "package3", name: "Package 3", pricePerPerson: 3000, activities: [...BASE_ACTIVITIES, ...package2Adds, ...package3Adds], adds: package3Adds },
];

/** Groups larger than this contact sales directly instead of using the form. */
export const LARGE_GROUP_LIMIT = 20;

export const SALES_EMAIL = "sales-lakeshore@oneclub.net.in";
export const SALES_PHONE_DISPLAY = "+91 99803 54716";
export const SALES_PHONE_HREF = "tel:+919980354716";

const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
export function formatRupees(amount: number) {
  return rupees.format(amount);
}
