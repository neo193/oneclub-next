"use client";

import { useEffect, useRef, useState } from "react";
import { currentFor, useResortPath } from "@/components/resort/use-resort-path";

type ResortNavProps = { membershipHref: string };

const pages = [
  { href: "/estate", label: "The estate" },
  { href: "/stay", label: "Stay" },
  { href: "/celebrations", label: "Celebrations" },
  { href: "/activities", label: "Activities" },
  { href: "/day-out", label: "Day out" },
];

/** Full menu on wide screens; a menu button with a full-screen panel below 1280px. */
export function ResortNav({ membershipHref }: ResortNavProps) {
  const [open, setOpen] = useState(false);
  const path = useResortPath();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const toggle = toggleRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.querySelector("a")?.focus();

    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    const wide = window.matchMedia("(min-width: 1280px)");
    const onWide = () => { if (wide.matches) setOpen(false); };
    window.addEventListener("keydown", onKeyDown);
    wide.addEventListener("change", onWide);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      wide.removeEventListener("change", onWide);
      toggle?.focus();
    };
  }, [open]);

  return <>
    <nav className="resort-nav" aria-label="Main">
      {pages.map((page) => <a key={page.href} href={page.href} aria-current={currentFor(path, page.href)}>{page.label}</a>)}
      <a className="resort-nav-gold" href={membershipHref}>Membership</a>
      <a className="resort-button resort-button-small" href="/enquire" aria-current={currentFor(path, "/enquire")}>Enquire now</a>
    </nav>

    <button
      ref={toggleRef}
      type="button"
      className="resort-menu-toggle"
      aria-expanded={open}
      aria-controls="resort-menu"
      aria-label={open ? "Close menu" : "Open menu"}
      onClick={() => setOpen((value) => !value)}
    >
      <span aria-hidden="true" />
      <span aria-hidden="true" />
      <span aria-hidden="true" />
    </button>

    <div id="resort-menu" ref={panelRef} className="resort-menu" hidden={!open}>
      <nav aria-label="Main">
        {pages.map((page) => <a key={page.href} href={page.href} aria-current={currentFor(path, page.href)}>{page.label}</a>)}
        <a className="resort-nav-gold" href={membershipHref}>Membership</a>
      </nav>
      <a className="resort-button" href="/enquire" aria-current={currentFor(path, "/enquire")}>Enquire now</a>
    </div>
  </>;
}
