import { NextResponse } from "next/server";
import { reportVersion } from "@/server/reportVersion";
import { hasRole } from "@/server/session";

export const dynamic = "force-dynamic";

/** Version of the restaurant's report data (owner only, like the page). */
export async function GET() {
  if (!(await hasRole("OWNER"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json({ v: await reportVersion("shop") });
}
