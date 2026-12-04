/**
 * One Club Resort is served only at https://resort.oneclub.net.in, by the same worker as the
 * One Club site (there is deliberately no dev address). `src/proxy.ts` rewrites every request on
 * that host to the `/resort` route segment, so `resort.oneclub.net.in/stay` renders
 * `src/app/(resort)/resort/stay`. On any other host `/resort/*` redirects to the resort domain.
 */
export const RESORT_PATH_PREFIX = "/resort";
export const RESORT_HOST = "resort.oneclub.net.in";
export const RESORT_ORIGIN = `https://${RESORT_HOST}`;
export const MAIN_ORIGIN = "https://oneclub.net.in";

/** Flip to true at launch, once the resort's final name is decided. */
export const RESORT_INDEXABLE = false;

/**
 * Where members ask for a stay. Until partner reservations (migration 053) are live, this opens a
 * support request on the "Partner property reservation" topic; switch to "/portal/reservations"
 * once that page exists on live and the resort has been added as a partner property.
 */
export const MEMBER_STAY_REQUEST_PATH = "/portal/support?category=reservation_change";

export function isResortHost(host: string | null | undefined) {
  return Boolean(host) && (host as string).split(":")[0].toLowerCase() === RESORT_HOST;
}

/** A link to a resort page; the site is always served at the root of the resort domain. */
export function resortPage(path = "/") {
  return path;
}

/** A link to the One Club site. */
export function mainSite(path: string) {
  return `${MAIN_ORIGIN}${path}`;
}
