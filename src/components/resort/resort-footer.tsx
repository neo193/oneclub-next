import Image from "next/image";
import { ResortFooterLinks } from "@/components/resort/resort-footer-links";

export function ResortFooter() {
  return (
    <footer className="resort-footer">
      <div className="resort-footer-brand">
        <Image src="/assets/oneclub-logo-silver-transparent.png" alt="" width={128} height={107} />
        <div>
          <strong>The Lake Shore</strong>
          <span>by One Club · Bangalore</span>
        </div>
      </div>
      <ResortFooterLinks />
      <div className="resort-footer-legal">
        <span>© {new Date().getFullYear()} The Lake Shore by One Club</span>
      </div>
    </footer>
  );
}
