import { headers } from "next/headers";

/**
 * One Club Resort is served from its own subdomain (resort.oneclub.net.in on live,
 * resort-<dev name>.oneclub.net.in on dev) by the same worker as the One Club site.
 * `src/proxy.ts` rewrites every request on a resort host to the `/resort` route
 * segment, so `resort.oneclub.net.in/stay` renders `src/app/(resort)/resort/stay`.
 * On any other host the pages stay reachable under `/resort` for previewing.
 */
export const RESORT_PATH_PREFIX = "/resort";

/** Live hosts of the main One Club site: `/resort/*` there redirects to the resort host. */
export const LIVE_MAIN_HOSTS = new Set(["oneclub.net.in", "www.oneclub.net.in"]);
export const LIVE_RESORT_ORIGIN = "https://resort.oneclub.net.in";

/** Flip to true at launch, once the resort's final name is decided. */
export const RESORT_INDEXABLE = false;

const RESORT_HOST_PATTERN = /^resort[.-]/i;

function hostnameOf(host: string) {
  return host.split(":")[0].toLowerCase();
}

export function isResortHost(host: string | null | undefined) {
  return Boolean(host) && RESORT_HOST_PATTERN.test(hostnameOf(host as string));
}

/** resort.oneclub.net.in → oneclub.net.in; resort-dev.oneclub.net.in → dev.oneclub.net.in. */
export function mainHostFor(resortHost: string) {
  return resortHost.replace(RESORT_HOST_PATTERN, "");
}

export type ResortLinks = {
  /** Builds a link to a resort page, e.g. `page("/stay")`. */
  page: (path?: string) => string;
  /** Builds a link to the One Club site (absolute when on the resort host). */
  main: (path: string) => string;
};

export async function getResortLinks(): Promise<ResortLinks> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("host");

  if (host && isResortHost(host)) {
    const protocol = requestHeaders.get("x-forwarded-proto") ?? "https";
    const mainOrigin = `${protocol}://${mainHostFor(host)}`;
    return {
      page: (path = "/") => path,
      main: (path) => `${mainOrigin}${path}`,
    };
  }

  return {
    page: (path = "/") => (path === "/" ? RESORT_PATH_PREFIX : `${RESORT_PATH_PREFIX}${path}`),
    main: (path) => path,
  };
}
