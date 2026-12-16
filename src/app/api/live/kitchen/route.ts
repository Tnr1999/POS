import { NextResponse, type NextRequest } from "next/server";
import { kitchenData, liveVersion } from "@/server/live";
import { hasRole } from "@/server/session";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await hasRole("STAFF", "SHOP"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const v = await liveVersion();
  if (req.nextUrl.searchParams.get("v") === v) return NextResponse.json({ v, unchanged: true });
  return NextResponse.json({ v, ...(await kitchenData()) });
}
