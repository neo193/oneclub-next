"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

type ToastTone = "success" | "error" | "warning" | "info";
type Toast = { id: number; message: string; tone: ToastTone; duration: number; path: string };
/**
 * notify(message, tone, duration)
 * - duration in ms; defaults to 5s (8s for errors).
 * - pass `persistent` (0, from @/lib/utils/toast) for important confirmations:
 *   the banner stays until the user dismisses it or moves to another page.
 */
type ToastContextValue = { notify: (message: string, tone?: ToastTone, duration?: number) => void };

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [paused, setPaused] = useState(false);
  const regionRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  const notify = useCallback((message: string, tone: ToastTone = "info", duration = tone === "error" ? 8000 : 5000) => {
    setPaused(false);
    setToast({ id: Date.now(), message, tone, duration, path: window.location.pathname });
  }, []);

  useEffect(() => {
    if (!toast || paused || toast.duration <= 0) return;
    const timer = window.setTimeout(() => setToast((current) => current?.id === toast.id ? null : current), toast.duration);
    return () => window.clearTimeout(timer);
  }, [paused, toast]);

  // A sticky banner belongs to the page it was raised on: drop it once the user navigates
  // elsewhere. Timed banners are left alone so "Taking you to your portal…" can follow the redirect.
  // (State is adjusted during render on a pathname change, per React's guidance, not in an effect.)
  const [lastPathname, setLastPathname] = useState(pathname);
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    if (toast && toast.duration <= 0 && toast.path !== pathname) setToast(null);
  }

  // Modal <dialog>s render in the browser's top layer, above any z-index. The
  // region is a manual popover so it can join the top layer too; re-showing it
  // for every new toast places it above any dialog that opened since.
  useLayoutEffect(() => {
    const region = regionRef.current;
    if (!region || typeof region.showPopover !== "function") return;
    if (toast) {
      if (region.matches(":popover-open")) region.hidePopover();
      region.showPopover();
    } else if (region.matches(":popover-open")) {
      region.hidePopover();
    }
  }, [toast]);

  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div ref={regionRef} className="toast-region" popover="manual" aria-live="polite" aria-atomic="true">
        {toast && (
          <div
            className={`toast-banner toast-${toast.tone}`}
            role={toast.tone === "error" ? "alert" : "status"}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
          >
            <span className="toast-indicator" aria-hidden="true" />
            <p>{toast.message}</p>
            <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification">×</button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within ToastProvider");
  return context;
}
