import Image from "next/image";
import { mainSite, resortPage } from "@/lib/resort/site";

export function ResortHeader() {
  return (
    <header className="resort-header">
      <a className="resort-brand" href={resortPage("/")} aria-label="One Club Resort, home">
        <Image src="/assets/oneclub-logo-silver-transparent.png" alt="" width={578} height={482} priority />
        <span>One Club Resort</span>
      </a>
      <nav className="resort-nav" aria-label="Main">
        <a href={resortPage("/estate")}>The estate</a>
        <a href={resortPage("/stay")}>Stay</a>
        <a className="resort-nav-gold" href={mainSite("/membership")}>Membership</a>
        <a className="resort-button resort-button-small" href={resortPage("/enquire")}>Plan a stay</a>
      </nav>
    </header>
  );
}
