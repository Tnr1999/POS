import { NextResponse } from "next/server";
import { readyCount } from "@/server/live";
import { hasRole } from "@/server/session";

export const dynamic = "force-dynamic";

/** One number for the rail badge: dishes waiting to be carried out. */
export async function GET() {
  if (!(await hasRole("STAFF", "SHOP"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json({ count: await readyCount() });
}
