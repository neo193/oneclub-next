import Image from "next/image";
import { mainSite, resortPage } from "@/lib/resort/site";

export function ResortFooter() {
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
        <a href={resortPage("/estate")}>The estate</a>
        <a href={resortPage("/stay")}>Stay</a>
        <a href={resortPage("/enquire")}>Plan a stay</a>
        <a className="resort-nav-gold" href={mainSite("/")}>One Club</a>
      </nav>
      <div className="resort-footer-legal">
        <span>© {new Date().getFullYear()} One Club. One Club Resort is part of One Club.</span>
        <span><a href={mainSite("/privacy")}>Privacy</a> · <a href={mainSite("/terms")}>Terms</a></span>
      </div>
    </footer>
  );
}
