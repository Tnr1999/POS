import { NextResponse, type NextRequest } from "next/server";
import { boothDataSlim, boothVersion, menuPartOf } from "@/server/booth";
import { hasRole } from "@/server/session";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await hasRole("STAFF", "EVENT"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const v = await boothVersion(id);
  const seen = req.nextUrl.searchParams.get("v");
  if (seen === v) return NextResponse.json({ v, unchanged: true });
  const data = await boothDataSlim(id, !!seen && menuPartOf(seen) === menuPartOf(v));
  if (!data) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ v, ...data });
}
