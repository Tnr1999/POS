import { NextResponse, type NextRequest } from "next/server";
import { boothDataSlim, boothVersion, menuPartOf } from "@/server/booth";
import { hasRole, replacedSession } from "@/server/session";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await hasRole("STAFF", "EVENT"))) {
    // Signed in again on another device: tell this one in plain JSON, so it can hand in its offline sales before going to the login page.
    if (await replacedSession()) return NextResponse.json({ replaced: true });
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const v = await boothVersion(id);
  const seen = req.nextUrl.searchParams.get("v");
  if (seen === v) return NextResponse.json({ v, unchanged: true });
  const data = await boothDataSlim(id, !!seen && menuPartOf(seen) === menuPartOf(v));
  if (!data) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ v, ...data });
}
