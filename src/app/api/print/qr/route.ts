import { NextResponse } from "next/server";
import { z } from "zod";
import { baseUrl } from "@/server/baseUrl";
import { currentSession, hasRole } from "@/server/session";
import { claimPrint, donePrint, requeueStale, staleCount } from "@/server/tableSession";

export const dynamic = "force-dynamic";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("claim") }),
  z.object({ action: z.literal("done"), sessionId: z.string().min(1).max(40), claimId: z.string().min(1).max(60) }),
  z.object({ action: z.literal("stale") }),
]);

/**
 * The counter screen's print queue. Restaurant staff only (never the kitchen / bar screens, which have no printer).
 *  claim: take the oldest table slip waiting (null = nothing) · done: the whole slip reached the printer · stale: put the slips that waited too long back.
 */
export async function POST(req: Request) {
  if (!(await hasRole("STAFF", "SHOP"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if ((await currentSession())?.area === "KITCHEN") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  if (p.data.action === "done") return NextResponse.json({ ok: await donePrint(p.data.sessionId, p.data.claimId) });
  if (p.data.action === "stale") { const n = await requeueStale(); return NextResponse.json({ ok: true, requeued: n, stale: await staleCount() }); }
  const { job, stale } = await claimPrint();
  if (!job) return NextResponse.json({ job: null, stale });
  return NextResponse.json({ job: { ...job, url: `${await baseUrl()}/t/${job.token}` }, stale });
}
