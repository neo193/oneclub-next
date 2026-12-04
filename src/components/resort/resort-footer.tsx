import Image from "next/image";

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
        <a href="/estate">The estate</a>
        <a href="/stay">Stay</a>
        <a href="/celebrations">Celebrations</a>
        <a href="/adventures">Adventures</a>
        <a href="/enquire">Enquire now</a>
      </nav>
      <div className="resort-footer-legal">
        <span>© {new Date().getFullYear()} One Club Resort</span>
      </div>
    </footer>
  );
}
