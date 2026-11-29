"use client";

import { useEffect } from "react";
import { useToast } from "@/components/ui/toast-provider";

/**
 * Shows a banner for a message passed through the URL (e.g. /login?password=updated)
 * and removes the listed query parameters so a refresh does not repeat it.
 */
export function UrlNotice({ message, tone = "info", duration, clearParams = [] }: { message?: string; tone?: "success" | "error" | "warning" | "info"; duration?: number; clearParams?: string[] }) {
  const { notify } = useToast();

  useEffect(() => {
    if (!message) return;
    notify(message, tone, duration);
    if (clearParams.length) {
      const url = new URL(window.location.href);
      clearParams.forEach((name) => url.searchParams.delete(name));
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
    // Show once per message.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message]);

  return null;
}
