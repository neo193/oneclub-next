import type { Profile } from "@/types/database";

/**
 * Member support topics and who may choose them. This is the single place to
 * change the support dropdown. It only shapes the UI: the database accepts any
 * valid category from a signed-in member (see migration 040), which is
 * acceptable because a mis-filed ticket grants nothing.
 */
export const supportTopics = [
  { value: "membership_access", label: "Membership access" },
  { value: "payment", label: "Payment & Billing" },
  { value: "event_booking", label: "Event booking & Guest places" },
  { value: "reservation_change", label: "Partner property reservation" },
  { value: "profile", label: "Profile & Information" },
  { value: "other", label: "Other inquiry" },
] as const;

export type SupportTopic = (typeof supportTopics)[number]["value"];

/** Labels for every category a ticket can have, including the deletion-only topic. */
export const supportTopicLabel: Record<string, string> = {
  ...Object.fromEntries(supportTopics.map((topic) => [topic.value, topic.label])),
  account_deletion: "Account deletion",
};

type MembershipState = Profile["membership_state"];

const topicsByState: Record<MembershipState, SupportTopic[]> = {
  none: ["membership_access", "profile", "other"],
  payment_pending: ["membership_access", "payment", "profile", "other"],
  active: ["membership_access", "payment", "event_booking", "reservation_change", "profile", "other"],
  suspended: ["membership_access", "payment", "profile", "other"],
  expired: ["membership_access", "payment", "profile", "other"],
  cancelled: ["membership_access", "payment", "profile", "other"],
};

/**
 * Topics a member may open a ticket for. Members who are not active cannot
 * reach the Events page, so they get the event topic only while they still have
 * an upcoming booking or a refund in progress.
 */
export function allowedSupportTopics(state: MembershipState, hasEventBookingNeedingAttention: boolean) {
  const allowed = new Set<SupportTopic>(topicsByState[state] ?? topicsByState.none);
  if (hasEventBookingNeedingAttention) allowed.add("event_booking");
  return supportTopics.filter((topic) => allowed.has(topic.value)).map((topic) => topic.value);
}
