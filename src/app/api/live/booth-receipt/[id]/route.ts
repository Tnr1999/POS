import { NextResponse } from "next/server";
import { boothReceipt } from "@/server/booth";
import { hasRole } from "@/server/session";

export const dynamic = "force-dynamic";

/** Read only: one PAID booth bill as saved, for drawing the bill to print. A plain GET (not a server action) so it never waits in the action queue in front of the next sale. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await hasRole("STAFF", "EVENT"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  if (id.length < 8 || id.length > 64) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const r = await boothReceipt(id); // null for a shop bill, an unpaid bill or no such bill
  if (!r) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ receipt: r }, { headers: { "Cache-Control": "no-store" } });
}
