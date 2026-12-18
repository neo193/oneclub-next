import { SITE_ORIGIN, SITE_PAGES } from "@/lib/site";

/** oneclub.net.in/sitemap.xml: the public pages in SITE_PAGES. */
export function GET() {
  const urls = SITE_PAGES.map((path) => `  <url><loc>${SITE_ORIGIN}${path}</loc></url>`).join("\n");
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
