"use client";

import { useEffect } from "react";

/**
 * Scroll reveals for the resort pages. Elements that start below the fold are hidden with `.resort-reveal` and
 * revealed (`.is-visible`) as they scroll into view; siblings in a row are staggered via `--reveal-delay`.
 * Progressive enhancement: nothing is hidden without JavaScript, nothing already on screen is touched (no flicker),
 * and nothing happens when the visitor prefers reduced motion. Styles live in resort.css ("Motion").
 */
const TARGETS = [
  ".resort-section-head",
  ".resort-split > *",
  ".resort-card",
  ".resort-chapter > .resort-photo",
  ".resort-chapter-copy",
  ".resort-note",
  ".resort-membership",
  ".resort-closing",
  ".resort-details > div",
  ".resort-enquire-head",
  ".resort-enquire > form",
  ".resort-form-after",
];
const STAGGER_S = 0.12;
const MAX_DELAY_S = 0.48;

export function ResortMotion() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.1, rootMargin: "0px 0px -6% 0px" });

    const fold = window.innerHeight * 0.94;
    for (const element of document.querySelectorAll<HTMLElement>(TARGETS.join(","))) {
      if (!element.closest(".resort") || element.getBoundingClientRect().top < fold) continue;
      // Stagger cards, detail rows and the copy beside a chapter photo.
      let delay = 0;
      if (element.matches(".resort-card, .resort-details > div")) {
        delay = Math.min([...element.parentElement!.children].indexOf(element) * STAGGER_S, MAX_DELAY_S);
      } else if (element.matches(".resort-chapter-copy, .resort-split > :nth-child(2)")) {
        delay = 0.15;
      }
      element.style.setProperty("--reveal-delay", `${delay}s`);
      element.classList.add("resort-reveal");
      observer.observe(element);
    }
    return () => observer.disconnect();
  }, []);

  return null;
}
