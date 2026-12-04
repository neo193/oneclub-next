import Image from "next/image";
import type { ResortLinks } from "@/lib/resort/site";

export function ResortHeader({ links }: { links: ResortLinks }) {
  return (
    <header className="resort-header">
      <a className="resort-brand" href={links.page("/")} aria-label="One Club Resort, home">
        <Image src="/assets/oneclub-logo-silver-transparent.png" alt="" width={578} height={482} priority />
        <span>One Club Resort</span>
      </a>
      <nav className="resort-nav" aria-label="Main">
        <a href={links.page("/estate")}>The estate</a>
        <a href={links.page("/stay")}>Stay</a>
        <a className="resort-nav-gold" href={links.main("/membership")}>Membership</a>
        <a className="resort-button resort-button-small" href={links.page("/enquire")}>Plan a stay</a>
      </nav>
    </header>
  );
}
