import { NextResponse, type NextRequest } from "next/server";
import { refreshSession } from "@/lib/supabase/proxy";
import { isResortHost, RESORT_ORIGIN, RESORT_PATH_PREFIX } from "@/lib/resort/site";

function isUnder(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function stripResortPrefix(pathname: string) {
  return pathname.slice(RESORT_PATH_PREFIX.length) || "/";
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // resort.oneclub.net.in: serve the /resort route segment at the root.
  if (isResortHost(request.headers.get("host"))) {
    if (isUnder(pathname, RESORT_PATH_PREFIX)) {
      const url = request.nextUrl.clone();
      url.pathname = stripResortPrefix(pathname);
      return NextResponse.redirect(url, 308);
    }
    const url = request.nextUrl.clone();
    url.pathname = pathname === "/" ? RESORT_PATH_PREFIX : `${RESORT_PATH_PREFIX}${pathname}`;
    return NextResponse.rewrite(url);
  }

  // The resort is only ever shown on its own domain.
  if (isUnder(pathname, RESORT_PATH_PREFIX)) {
    return NextResponse.redirect(`${RESORT_ORIGIN}${stripResortPrefix(pathname)}${search}`, 308);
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
  // Every page request, so the resort domain can be routed; build output and static files are skipped.
  matcher: ["/((?!_next/|__vinext/|assets/|favicon\\.ico).*)"],
};
