import { isSiteHost, SITE_ORIGIN } from "@/lib/site";

/** oneclub.net.in/robots.txt. The resort domain never reaches this route (src/proxy.ts sends it to the resort's own). */
export function GET(request: Request) {
  const body = isSiteHost(request.headers.get("host"))
    ? `User-agent: *\nAllow: /\nDisallow: /portal\nDisallow: /staff\nDisallow: /auth/\nDisallow: /api/\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`
    : "User-agent: *\nDisallow: /\n";
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
