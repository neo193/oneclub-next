import Image from "next/image";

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
      <nav className="resort-footer-links" aria-label="Footer">
        <a href="/estate">The estate</a>
        <a href="/stay">Stay</a>
        <a href="/celebrations">Celebrations</a>
        <a href="/activities">Activities</a>
        <a href="/enquire">Enquire now</a>
      </nav>
      <div className="resort-footer-legal">
        <span>© {new Date().getFullYear()} The Lake Shore by One Club</span>
      </div>
    </footer>
  );
}
