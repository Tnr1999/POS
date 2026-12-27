import { NextResponse } from "next/server";
import { z } from "zod";
import { hit } from "@/lib/rateLimit";
import { prisma } from "@/server/db";
import { isDomainError } from "@/server/errors";
import { notifyOrdered } from "@/server/notify";
import { placeOrder } from "@/server/orders";
import { clientIp } from "@/server/session";

const body = z.object({
  submissionId: z.string().min(8).max(64),
  /** the open bill this page was showing (null: it showed none) */
  seenOrderId: z.string().max(40).nullish(),
  note: z.string().max(200).nullish(),
  lines: z
    .array(z.object({ menuItemId: z.string().min(1).max(40), qty: z.number().int().min(1).max(20), note: z.string().max(120).nullish() }))
    .min(1)
    .max(30),
});

/** Public: a diner sends their cart to the kitchen. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Generous for a real table, tight enough to stop someone scripting 1000 orders.
  if (!hit(`order:${await clientIp()}:${token.slice(0, 64)}`, 10, 5 * 60_000)) {
    return NextResponse.json({ ok: false, code: "SLOW_DOWN", error: "ส่งบ่อยเกินไป รอสักครู่แล้วลองใหม่" }, { status: 429 });
  }
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, code: "INVALID", error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });

  // The sitting this slip belongs to (open or not: a closed one is refused INSIDE the order transaction, after a repeated submission is recognised).
  const ses = await prisma.tableSession.findUnique({ where: { token: token.slice(0, 64) }, select: { id: true } });
  if (!ses) return NextResponse.json({ ok: false, code: "TABLE_NOT_FOUND", error: "QR นี้ใช้ไม่ได้แล้ว ขอใบใหม่จากพนักงาน" }, { status: 404 });

  try {
    const { seenOrderId, ...order } = parsed.data;
    const r = await placeOrder({ sessionId: ses.id, source: "CUSTOMER", ...order, expectOpenOrderId: seenOrderId ?? undefined });
    notifyOrdered(r.orderId, parsed.data.submissionId, r.duplicate);
    return NextResponse.json({ ok: true, orderId: r.orderId });
  } catch (e) {
    if (isDomainError(e)) {
      if (e.code === "SESSION_CLOSED") return NextResponse.json({ ok: false, code: e.code, error: "โต๊ะเพิ่งปิด รายการนี้ยังไม่ได้ส่งเข้าครัว · ถ้ายังอยากสั่ง เรียกพนักงานได้เลย" }, { status: 410 });
      const status = e.code === "SOLD_OUT" || e.code === "ITEM_UNAVAILABLE" || e.code === "ORDER_CLOSED" ? 409 : 400;
      return NextResponse.json({ ok: false, code: e.code, error: e.message, ...e.detail }, { status });
    }
    console.error("customer order failed", e);
    return NextResponse.json({ ok: false, code: "SERVER", error: "ระบบขัดข้อง ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
