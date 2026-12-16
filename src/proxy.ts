import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, canAccess, verifySession } from "@/lib/auth";

/**
 * First gate: bounce visitors without a valid session before any page code
 * runs. This is a convenience (clean redirects, 401s) - every page, action and
 * route handler also checks the role itself, so nothing relies on this alone.
 */
export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const role = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  const ownerOnly = pathname.startsWith("/admin") || pathname.startsWith("/reports") || pathname.startsWith("/api/reports");

  if (!canAccess(role, ownerOnly ? "OWNER" : "STAFF")) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = role ? "/pos" : "/login";
    url.search = role ? "" : `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/pos/:path*", "/booth/:path*", "/kitchen/:path*", "/admin/:path*", "/reports/:path*", "/receipt/:path*", "/api/live/pos", "/api/live/kitchen", "/api/live/booth/:path*", "/api/reports/:path*"],
};
