"use client";

import { usePathname } from "next/navigation";
import { RESORT_PATH_PREFIX } from "@/lib/resort/site";

/**
 * The resort page being shown, as the visitor sees it ("/stay"). On the resort domain `src/proxy.ts` rewrites
 * "/stay" to the "/resort/stay" route, so the server may report either form; both are normalised here so the
 * server render and the browser agree.
 */
export function useResortPath() {
  const pathname = usePathname() || "/";
  const path = pathname === RESORT_PATH_PREFIX || pathname.startsWith(`${RESORT_PATH_PREFIX}/`)
    ? pathname.slice(RESORT_PATH_PREFIX.length)
    : pathname;
  return path.replace(/\/+$/, "") || "/";
}

/** aria-current for a resort link: marks the page the visitor is on. */
export function currentFor(path: string, href: string) {
  return path === href ? ("page" as const) : undefined;
}
