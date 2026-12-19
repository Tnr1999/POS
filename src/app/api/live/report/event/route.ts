import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/server/db";
import { reportVersion } from "@/server/reportVersion";
import { hasRole } from "@/server/session";

export const dynamic = "force-dynamic";

/** Version of the booth report data. All booths: owner only (like /event/reports). One booth: booth staff too (like that booth's summary page). */
export async function GET(req: NextRequest) {
  const booth = req.nextUrl.searchParams.get("booth") || undefined;
  if (!(booth ? await hasRole("STAFF", "EVENT") : await hasRole("OWNER"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (booth && !(await prisma.booth.findUnique({ where: { id: booth }, select: { id: true } }))) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ v: await reportVersion("event", booth) });
}
