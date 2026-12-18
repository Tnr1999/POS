import { NextResponse, type NextRequest } from "next/server";
import { hit } from "@/lib/rateLimit";
import { customerData, customerVersion } from "@/server/live";
import { clientIp } from "@/server/session";

export const dynamic = "force-dynamic";

/**
 * Public: what a diner may see for their own table (their bill + stock levels).
 * The phone sends the fingerprint it last saw; nothing changed = a tiny "unchanged" answer.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // One café wifi is one IP for every table, so this is generous; it only stops a runaway loop.
  if (!hit(`live:${await clientIp()}`, 300, 60_000)) return NextResponse.json({ error: "slow_down" }, { status: 429 });
  const t = token.slice(0, 64);
  const v = await customerVersion(t); // read first: a change landing in between just means one more refresh
  if (v === null) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (req.nextUrl.searchParams.get("v") === v) return NextResponse.json({ v, unchanged: true });
  const data = await customerData(t);
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ v, ...data });
}
