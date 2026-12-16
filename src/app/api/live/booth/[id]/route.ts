import { NextResponse, type NextRequest } from "next/server";
import { boothData, boothVersion } from "@/server/booth";
import { hasRole } from "@/server/session";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await hasRole("STAFF", "EVENT"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const v = await boothVersion(id);
  if (req.nextUrl.searchParams.get("v") === v) return NextResponse.json({ v, unchanged: true });
  const data = await boothData(id);
  if (!data) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ v, ...data });
}
