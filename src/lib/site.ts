/**
 * The One Club site's public address, for robots.txt and the sitemap. Only this host is offered to search engines:
 * the dev Worker runs the same code on another address and tells crawlers to stay away.
 * The resort (resort.oneclub.net.in) has its own robots.txt and sitemap: see src/lib/resort/site.ts.
 */
export const SITE_HOST = "oneclub.net.in";
export const SITE_ORIGIN = `https://${SITE_HOST}`;

/** Public marketing pages, for the sitemap. Add a new public page here. (/privacy and /terms are drafts until launch.) */
export const SITE_PAGES = ["/", "/about", "/membership", "/benefits", "/partners", "/events", "/contact"] as const;

export function isSiteHost(host: string | null | undefined) {
  return Boolean(host) && (host as string).split(":")[0].toLowerCase() === SITE_HOST;
}
