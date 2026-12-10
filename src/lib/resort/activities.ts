/**
 * Activities a day visitor can add in the day-visit enquiry form (shared by the form and its server action).
 * Only the adventure activities and the game room are add-ons. Lunch, the pool, rain dance, badminton and cricket
 * are part of every visit (day visitor or staying), so they are not options. Meal details per guest type are in
 * CLAUDE.md (The Lake Shore section).
 */
export const DAY_VISIT_OPTIONS = [
  "Zipline",
  "ATV track",
  "Kayaking",
  "Game room (foosball and table tennis)",
] as const;
