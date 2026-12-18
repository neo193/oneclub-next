"use client";

import Image from "next/image";
import { useEffect, useReducer, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from "react";
import type { ResortPhotoTone } from "@/components/resort/resort-photo";

export type ResortGallerySlide = {
  src: string;
  /** What the photograph shows; used as alt text. */
  label: string;
};

type ResortGalleryProps = {
  /** Names the gallery for screen readers, e.g. "Photographs of the villa". */
  label: string;
  slides: ResortGallerySlide[];
  tone: ResortPhotoTone;
  /** Time each photograph stays before the next slides in. */
  intervalMs?: number;
  sizes?: string;
};

type State = { index: number; previous: number; loaded: Set<number> };

/**
 * Photographs are fetched once they are the current slide or next to it, then kept. They load eagerly: the browser's
 * lazy loading would wait until a waiting slide is on screen, i.e. until it is already sliding in.
 */
function withNeighbours(loaded: Set<number>, index: number, count: number) {
  const next = new Set(loaded);
  for (const offset of [-1, 0, 1]) next.add((index + offset + count) % count);
  return next;
}

function reducer(state: State, action: { step: number; count: number }): State {
  const index = (state.index + action.step + action.count) % action.count;
  return { index, previous: state.index, loaded: withNeighbours(state.loaded, index, action.count) };
}

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
function subscribeReducedMotion(callback: () => void) {
  const query = window.matchMedia(reducedMotionQuery);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

/**
 * A set of photographs in the space of one ResortPhoto. Slides on by itself every `intervalMs`, with previous and
 * next buttons, arrow keys and swipes. It waits while the pointer or keyboard focus is on it, while it is off
 * screen or the tab is hidden, and when paused; with reduced motion it starts paused and changes without sliding.
 */
export function ResortGallery({ label, slides, tone, intervalMs = 2000, sizes = "(max-width: 900px) 100vw, 50vw" }: ResortGalleryProps) {
  const count = slides.length;
  const [state, dispatch] = useReducer(reducer, { index: 0, previous: 0, loaded: withNeighbours(new Set(), 0, count) });
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, () => window.matchMedia(reducedMotionQuery).matches, () => false);
  const [playChoice, setPlayChoice] = useState<boolean | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);
  const swipeStart = useRef<number | null>(null);

  const playing = playChoice ?? !reducedMotion;
  const running = count > 1 && playing && !hovered && !focused && onScreen && pageVisible;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.35 });
    observer.observe(root);
    const onVisibility = () => setPageVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => dispatch({ step: 1, count }), intervalMs);
    return () => window.clearInterval(timer);
  }, [running, intervalMs, count, state.index]);

  const go = (step: number) => dispatch({ step, count });

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft") { event.preventDefault(); go(-1); }
    if (event.key === "ArrowRight") { event.preventDefault(); go(1); }
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") swipeStart.current = event.clientX;
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (swipeStart.current === null) return;
    const distance = event.clientX - swipeStart.current;
    swipeStart.current = null;
    if (Math.abs(distance) > 40) go(distance < 0 ? 1 : -1);
  };

  return (
    <div
      ref={rootRef}
      className={`resort-photo resort-photo-${tone} resort-gallery`}
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
      onKeyDown={onKeyDown}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { swipeStart.current = null; }}
    >
      <div className="resort-gallery-track" aria-live={running ? "off" : "polite"}>
        {slides.map((slide, i) => {
          // Position relative to the current slide: 0 is shown, 1 waits on the right, -1 has just left to the left.
          const offset = (i - state.index + count) % count;
          const position = offset === 0 ? 0 : offset === count - 1 ? -1 : 1;
          const moving = !reducedMotion && (i === state.index || i === state.previous);
          return (
            <div
              key={slide.src}
              className="resort-gallery-slide"
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${count}`}
              aria-hidden={i !== state.index}
              style={{ transform: `translateX(${position * 100}%)`, transition: moving ? undefined : "none", visibility: moving || i === state.index ? "visible" : "hidden" }}
            >
              {state.loaded.has(i) ? <Image src={slide.src} alt={slide.label} fill sizes={sizes} loading="eager" /> : null}
            </div>
          );
        })}
      </div>
      {count > 1 ? <>
        <button type="button" className="resort-gallery-arrow resort-gallery-prev" aria-label="Previous photograph" onClick={() => go(-1)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <button type="button" className="resort-gallery-arrow resort-gallery-next" aria-label="Next photograph" onClick={() => go(1)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
        </button>
        <div className="resort-gallery-bar">
          <button type="button" className="resort-gallery-play" aria-label={playing ? "Pause the slideshow" : "Play the slideshow"} onClick={() => setPlayChoice(!playing)}>
            {playing
              ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12" /></svg>
              : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5l11 6.5-11 6.5z" /></svg>}
          </button>
          <span className="resort-gallery-count" aria-hidden="true">{state.index + 1} / {count}</span>
        </div>
      </> : null}
    </div>
  );
}
