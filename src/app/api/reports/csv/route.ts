import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/server/db";
import { addDays, dayStart, todayInShop } from "@/server/reports";
import { hasRole } from "@/server/session";

export const dynamic = "force-dynamic";

const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
const ymd = /^\d{4}-\d{2}-\d{2}$/;

/** Paid bills for a date range as CSV (opens in Excel; UTF-8 BOM so Thai displays correctly). */
export async function GET(req: NextRequest) {
  if (!(await hasRole("OWNER"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const p = req.nextUrl.searchParams;
  const today = todayInShop();
  const from = ymd.test(p.get("from") ?? "") ? p.get("from")! : today;
  const to = ymd.test(p.get("to") ?? "") ? p.get("to")! : from;

  const booth = p.get("booth") || undefined;
  const area = p.get("area");
  const areaWhere = area === "shop" ? { boothId: null } : area === "event" ? { boothId: { not: null } } : {};
  const orders = await prisma.order.findMany({
    where: { status: "PAID", paidAt: { gte: dayStart(from), lt: dayStart(addDays(to, 1)) }, ...areaWhere, ...(booth ? { boothId: booth } : {}) },
    orderBy: { paidAt: "asc" },
    take: 20000,
    select: {
      no: true, paidAt: true, type: true, payMethod: true, subtotal: true, discount: true, serviceAmount: true, vatAmount: true, total: true,
      queueNo: true,
      table: { select: { name: true } },
      booth: { select: { name: true, prefix: true } },
    },
  });
  const baht = (n: number | null) => ((n ?? 0) / 100).toFixed(2);
  const rows = [
    ["เลขที่บิล", "วันที่เวลา", "บูธ", "คิว", "โต๊ะ/ประเภท", "วิธีชำระ", "ยอดรวมก่อนลด", "ส่วนลด", "ค่าบริการ", "VAT", "ยอดสุทธิ"].map(q).join(","),
    ...orders.map((o) =>
      [
        o.no,
        q(o.paidAt!.toLocaleString("sv-SE", { timeZone: "Asia/Bangkok" })),
        q(o.booth?.name ?? "-"),
        q(o.booth && o.queueNo != null ? `${o.booth.prefix}${o.queueNo}` : "-"),
        q(o.table?.name ?? (o.type === "TAKEAWAY" ? "กลับบ้าน" : "-")),
        o.payMethod,
        baht(o.subtotal), baht(o.discount), baht(o.serviceAmount), baht(o.vatAmount), baht(o.total),
      ].join(","),
    ),
  ];
  return new NextResponse("﻿" + rows.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sales${area ? `-${area}` : ""}-${from}_${to}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
