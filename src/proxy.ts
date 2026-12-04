import { NextResponse, type NextRequest } from "next/server";
import { refreshSession } from "@/lib/supabase/proxy";
import { isResortHost, LIVE_MAIN_HOSTS, LIVE_RESORT_ORIGIN, RESORT_PATH_PREFIX } from "@/lib/resort/site";

function isUnder(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function stripResortPrefix(pathname: string) {
  return pathname.slice(RESORT_PATH_PREFIX.length) || "/";
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const host = request.headers.get("host") ?? request.nextUrl.host;

  // One Club Resort subdomain: serve the /resort route segment at the root.
  if (isResortHost(host)) {
    if (isUnder(pathname, RESORT_PATH_PREFIX)) {
      const url = request.nextUrl.clone();
      url.pathname = stripResortPrefix(pathname);
      return NextResponse.redirect(url, 308);
    }
    const url = request.nextUrl.clone();
    url.pathname = pathname === "/" ? RESORT_PATH_PREFIX : `${RESORT_PATH_PREFIX}${pathname}`;
    return NextResponse.rewrite(url);
  }

  // The live One Club site sends /resort/* to the resort subdomain; elsewhere it stays as a preview.
  if (isUnder(pathname, RESORT_PATH_PREFIX)) {
    const hostname = host.split(":")[0].toLowerCase();
    if (LIVE_MAIN_HOSTS.has(hostname)) {
      return NextResponse.redirect(`${LIVE_RESORT_ORIGIN}${stripResortPrefix(pathname)}${search}`, 308);
    }
    return NextResponse.next();
  }

  // Session refresh is only needed before protected server-rendered routes.
  // Running it for public and authentication pages makes those pages depend on
  // Supabase availability and previously introduced 25-second retry delays.
  if (isUnder(pathname, "/portal") || isUnder(pathname, "/staff")) {
    return refreshSession(request);
  }

  return NextResponse.next();
}

export const config = {
  // Every page request, so the resort subdomain can be routed; build output and static files are skipped.
  matcher: ["/((?!_next/|__vinext/|assets/|favicon\\.ico).*)"],
};
