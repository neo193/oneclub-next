/**
 * The Lake Shore by One Club (the resort) is served only at https://resort.oneclub.net.in, by the same worker as the
 * One Club site (there is deliberately no dev address). `src/proxy.ts` rewrites every request on
 * that host to the `/resort` route segment, so `resort.oneclub.net.in/stay` renders
 * `src/app/(resort)/resort/stay`. On any other host `/resort/*` redirects to the resort domain.
 *
 * The resort site stands on its own: it uses no Supabase, and its only link to One Club is the
 * gold "Membership" link to the One Club home page. Enquiries go to a Google Sheet (see
 * `src/app/(resort)/resort/enquire/actions.ts`).
 */
export const RESORT_PATH_PREFIX = "/resort";
export const RESORT_HOST = "resort.oneclub.net.in";
export const RESORT_ORIGIN = `https://${RESORT_HOST}`;

/** The only link from the resort site to One Club: its home page. */
export const ONE_CLUB_HOME = "https://oneclub.net.in/";

/** Search engines may index the resort (switched on 2026-12-18). Also serves /robots.txt and /sitemap.xml. */
export const RESORT_INDEXABLE = true;

/** Public pages, for the sitemap. Add a new resort page here. */
export const RESORT_PAGES = ["/", "/estate", "/stay", "/celebrations", "/activities", "/day-out", "/enquire"] as const;

export function isResortHost(host: string | null | undefined) {
  return Boolean(host) && (host as string).split(":")[0].toLowerCase() === RESORT_HOST;
}
