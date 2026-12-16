import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, areaOfPath, canAccess, canWorkIn, verifySessionFull } from "@/lib/auth";

/**
 * First gate: bounce visitors without a valid session before any page code
 * runs. This is a convenience (clean redirects, 401s) - every page, action and
 * route handler also checks the role itself, so nothing relies on this alone.
 */
export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const session = await verifySessionFull(req.cookies.get(SESSION_COOKIE)?.value);
  const role = session?.role ?? null;
  const area = areaOfPath(pathname);
  // Owner-only: the management hubs, menu / stock / tables / booths, reports and settings of either area.
  const ownerOnly = /^\/(shop|event)\/(manage|menu|stock|tables|booths|reports|settings)(\/|$)/.test(pathname) || pathname.startsWith("/settings");

  // Someone allowed into only one side (shop or booth) is turned away from the other.
  const wrongSide = !!session && !!area && !canWorkIn(session.area, area);

  if (!canAccess(role, ownerOnly ? "OWNER" : "STAFF") || wrongSide) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = role ? "/" : "/login";
    url.search = role ? "" : `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/shop/:path*", "/event/:path*", "/settings/:path*", "/receipt/:path*", "/api/live/pos", "/api/live/kitchen", "/api/live/booth/:path*"],
};
