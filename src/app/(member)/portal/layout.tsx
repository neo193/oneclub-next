import type { ReactNode } from "react";
import "./member.css";
import { AppShell } from "@/components/layout/app-shell";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth/profile";
import { reservationsEnabled } from "@/lib/features";

const navigation = [
  { href: "/portal", label: "My Portal" },
  { href: "/portal/benefits", label: "Benefits" },
  { href: "/portal/events", label: "Events" },
  { href: "/portal/reservations", label: "Reservations" },
  { href: "/portal/directory", label: "Directory" },
  { href: "/portal/profile", label: "Profile" },
  { href: "/portal/support", label: "Support" },
];

export default async function MemberLayout({ children }: { children: ReactNode }) {
  const profile = await requireProfile("/portal");
  if (profile.app_role !== "member") redirect("/staff");
  const items = reservationsEnabled() ? navigation : navigation.filter((item) => item.href !== "/portal/reservations");
  return <AppShell navigation={items} section="member">{children}</AppShell>;
}
