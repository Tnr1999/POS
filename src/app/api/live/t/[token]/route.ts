import { NextResponse } from "next/server";
import { hit } from "@/lib/rateLimit";
import { customerData } from "@/server/live";
import { clientIp } from "@/server/session";

export const dynamic = "force-dynamic";

/** Public: what a diner may see for their own table (their bill + stock levels). */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!hit(`live:${await clientIp()}`, 120, 60_000)) return NextResponse.json({ error: "slow_down" }, { status: 429 });
  const data = await customerData(token.slice(0, 64));
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json(data);
}
