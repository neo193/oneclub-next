import Image from "next/image";
import type { ResortLinks } from "@/lib/resort/site";

export function ResortFooter({ links }: { links: ResortLinks }) {
  return (
    <footer className="resort-footer">
      <div className="resort-footer-brand">
        <Image src="/assets/oneclub-logo-silver-transparent.png" alt="" width={578} height={482} />
        <div>
          <strong>One Club Resort</strong>
          <span>Bangalore</span>
        </div>
      </div>
      <nav className="resort-footer-links" aria-label="Footer">
        <a href={links.page("/estate")}>The estate</a>
        <a href={links.page("/stay")}>Stay</a>
        <a href={links.page("/enquire")}>Plan a stay</a>
        <a className="resort-nav-gold" href={links.main("/")}>One Club</a>
      </nav>
      <div className="resort-footer-legal">
        <span>© {new Date().getFullYear()} One Club. One Club Resort is part of One Club.</span>
        <span><a href={links.main("/privacy")}>Privacy</a> · <a href={links.main("/terms")}>Terms</a></span>
      </div>
    </footer>
  );
}
