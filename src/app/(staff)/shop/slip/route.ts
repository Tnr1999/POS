import { NextResponse, type NextRequest } from "next/server";
import { sendSlip, slipBillKnown, slipReady } from "@/server/slip";
import { currentWho } from "@/server/who";
import { hasRole } from "@/server/session";

export const dynamic = "force-dynamic";

/** Is the slip room set up? Asked by the page after it opens, so a slow Discord never slows the page itself. */
export async function GET(req: NextRequest) {
  if (!(await hasRole("STAFF", "SHOP"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = req.nextUrl.searchParams;
  if (q.get("submissionId")) return NextResponse.json({ found: await slipBillKnown(q.get("boothId") ?? "", q.get("submissionId") ?? "") }); // is the offline bill in yet?
  return NextResponse.json({ ready: await slipReady() });
}

/** A transfer-slip photo for one restaurant bill. Signed-in staff of this side only; the bill, amount and seller come from the database. */
export async function POST(req: NextRequest) {
  if (!(await hasRole("STAFF", "SHOP"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  let form: FormData;
  try { form = await req.formData(); } catch { return NextResponse.json({ error: "bad_request" }, { status: 400 }); }
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const str = (k: string) => { const v = form.get(k); return typeof v === "string" && v.length <= 80 ? v : undefined; };
  const r = await sendSlip("SHOP", { orderId: str("orderId"), boothId: str("boothId"), submissionId: str("submissionId") }, new Uint8Array(await file.arrayBuffer()), await currentWho());
  return r.ok ? NextResponse.json({ ok: true, ...(r.duplicate ? { duplicate: true } : {}) }) : NextResponse.json({ error: r.error }, { status: r.status });
}
