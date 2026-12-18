"use client";

import { currentFor, useResortPath } from "@/components/resort/use-resort-path";

const links = [
  { href: "/estate", label: "The estate" },
  { href: "/stay", label: "Stay" },
  { href: "/celebrations", label: "Celebrations" },
  { href: "/activities", label: "Activities" },
  { href: "/day-out", label: "Day out" },
  { href: "/enquire", label: "Enquire now" },
];

/** Footer navigation; marks the current page like the header does. */
export function ResortFooterLinks() {
  const path = useResortPath();
  return (
    <nav className="resort-footer-links" aria-label="Footer">
      {links.map((link) => <a key={link.href} href={link.href} aria-current={currentFor(path, link.href)}>{link.label}</a>)}
    </nav>
  );
}
