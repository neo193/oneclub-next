import { RESORT_INDEXABLE, RESORT_ORIGIN } from "@/lib/resort/site";

/** resort.oneclub.net.in/robots.txt (src/proxy.ts rewrites it to this route). */
export function GET() {
  const body = RESORT_INDEXABLE
    ? `User-agent: *\nAllow: /\n\nSitemap: ${RESORT_ORIGIN}/sitemap.xml\n`
    : "User-agent: *\nDisallow: /\n";
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
