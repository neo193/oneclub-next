import Image from "next/image";
import { ONE_CLUB_HOME } from "@/lib/resort/site";

export function ResortHeader() {
  return (
    <header className="resort-header">
      {/* Plain links on purpose: on the resort domain "/" is the resort home, rewritten by src/proxy.ts. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a className="resort-brand" href="/" aria-label="One Club Resort, home">
        <Image src="/assets/oneclub-logo-silver-transparent.png" alt="" width={578} height={482} priority />
        <span>One Club Resort</span>
      </a>
      <nav className="resort-nav" aria-label="Main">
        <a href="/estate">The estate</a>
        <a href="/stay">Stay</a>
        <a href="/celebrations">Celebrations</a>
        <a href="/activities">Activities</a>
        <a className="resort-nav-gold" href={ONE_CLUB_HOME}>Membership</a>
        <a className="resort-button resort-button-small" href="/enquire">Enquire now</a>
      </nav>
    </header>
  );
}
