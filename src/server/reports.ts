import "server-only";
import { prisma } from "./db";

const TZ = "Asia/Bangkok"; // UTC+7, no daylight saving

/**
 * The shop's day does not start at midnight: a night shift that runs past 00:00 is still the same day, so the new day
 * starts at this hour (shop time). The ONE value used everywhere: queue numbers, today's bills, closing, reports, the Discord /ยอดวันนี้.
 */
export const DAY_STARTS_AT = 2;

/** The shop day (YYYY-MM-DD) an instant belongs to: 01:59 is still yesterday, 02:00 is the new day. */
export function todayInShop(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(now.getTime() - DAY_STARTS_AT * 3_600_000)); // YYYY-MM-DD
}

/** Start of a shop day as an instant (DAY_STARTS_AT o'clock shop time). */
export function dayStart(ymd: string): Date {
  return new Date(`${ymd}T${String(DAY_STARTS_AT).padStart(2, "0")}:00:00+07:00`);
}

export function addDays(ymd: string, n: number): string {
  const d = dayStart(ymd);
  d.setUTCDate(d.getUTCDate() + n);
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
}

export type Report = Awaited<ReturnType<typeof salesReport>>;

/**
 * Paid sales from `from` to `to` inclusive (shop-local YYYY-MM-DD).
 * `boothId`: omit = the whole shop, a string = that booth only.
 */
export type ReportArea = "shop" | "event";

export async function salesReport(from: string, to: string, boothId?: string, area?: ReportArea) {
  const gte = dayStart(from);
  const lt = dayStart(addDays(to, 1));
  // area filter: shop = bills with no booth (tables / takeaway), event = bills sold at any booth.
  const areaWhere = area === "shop" ? { boothId: null } : area === "event" ? { boothId: { not: null } } : {};
  const where = { status: "PAID" as const, paidAt: { gte, lt }, ...areaWhere, ...(boothId ? { boothId } : {}) };
  const ar = area ?? null;
  const singleDay = from === to;
  // The raw queries below take the same filter. `IS NOT DISTINCT FROM` with a null parameter means "any booth".
  const booth = boothId ?? null;

  const [sum, byMethod, splitRows, byBooth, cashByBooth, series, top, sold, recent, cancelled] = await Promise.all([
    prisma.order.aggregate({ where, _sum: { total: true, discount: true, serviceAmount: true }, _count: true }),
    // Money by method comes from the payments, so a bill paid half cash / half transfer counts in both.
    // Bill counts count a split bill once, under "split", not once per method.
    prisma.$queryRaw<{ method: "CASH" | "PROMPTPAY" | "CARD"; amount: bigint; bills: bigint }[]>`
      SELECT p."method", COALESCE(SUM(p."amount"), 0) AS amount,
             COUNT(*) FILTER (WHERE n.parts = 1) AS bills
      FROM "Payment" p
      JOIN "Order" o ON o.id = p."orderId"
      JOIN (SELECT "orderId", COUNT(*) AS parts FROM "Payment" GROUP BY "orderId") n ON n."orderId" = o.id
      WHERE o.status = 'PAID' AND o."paidAt" >= ${gte} AND o."paidAt" < ${lt} AND (${booth}::text IS NULL OR o."boothId" = ${booth}) AND (${ar}::text IS NULL OR (${ar}::text = 'shop' AND o."boothId" IS NULL) OR (${ar}::text = 'event' AND o."boothId" IS NOT NULL))
      GROUP BY p."method"`,
    prisma.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*) AS n FROM "Order" o
      WHERE o.status = 'PAID' AND o."paidAt" >= ${gte} AND o."paidAt" < ${lt} AND (${booth}::text IS NULL OR o."boothId" = ${booth}) AND (${ar}::text IS NULL OR (${ar}::text = 'shop' AND o."boothId" IS NULL) OR (${ar}::text = 'event' AND o."boothId" IS NOT NULL))
        AND (SELECT COUNT(*) FROM "Payment" p WHERE p."orderId" = o.id) > 1`,
    prisma.order.groupBy({ by: ["boothId"], where: { status: "PAID", paidAt: { gte, lt }, ...areaWhere }, _sum: { total: true }, _count: true }),
    prisma.$queryRaw<{ boothId: string | null; cash: bigint }[]>`
      SELECT o."boothId", COALESCE(SUM(p."amount"), 0) AS cash
      FROM "Payment" p JOIN "Order" o ON o.id = p."orderId"
      WHERE p."method" = 'CASH' AND o.status = 'PAID' AND o."paidAt" >= ${gte} AND o."paidAt" < ${lt} AND (${ar}::text IS NULL OR (${ar}::text = 'shop' AND o."boothId" IS NULL) OR (${ar}::text = 'event' AND o."boothId" IS NOT NULL))
      GROUP BY o."boothId"`.then((rows) => new Map(rows.map((r) => [r.boothId, Number(r.cash)]))),
    singleDay
      ? prisma.$queryRaw<{ label: string; count: bigint; total: bigint }[]>`
          SELECT to_char("paidAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Bangkok', 'HH24') AS label, COUNT(*) AS count, COALESCE(SUM("total"),0) AS total
          FROM "Order" WHERE status = 'PAID' AND "paidAt" >= ${gte} AND "paidAt" < ${lt} AND (${booth}::text IS NULL OR "boothId" = ${booth}) AND (${ar}::text IS NULL OR (${ar}::text = 'shop' AND "boothId" IS NULL) OR (${ar}::text = 'event' AND "boothId" IS NOT NULL))
          GROUP BY 1 ORDER BY 1`
      : prisma.$queryRaw<{ label: string; count: bigint; total: bigint }[]>`
          SELECT to_char(("paidAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Bangkok') - make_interval(hours => ${DAY_STARTS_AT}::int), 'YYYY-MM-DD') AS label, COUNT(*) AS count, COALESCE(SUM("total"),0) AS total
          FROM "Order" WHERE status = 'PAID' AND "paidAt" >= ${gte} AND "paidAt" < ${lt} AND (${booth}::text IS NULL OR "boothId" = ${booth}) AND (${ar}::text IS NULL OR (${ar}::text = 'shop' AND "boothId" IS NULL) OR (${ar}::text = 'event' AND "boothId" IS NOT NULL))
          GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw<{ name: string; qty: bigint; revenue: bigint }[]>`
      SELECT oi.name, SUM(oi.qty) AS qty, SUM(oi.price * oi.qty) AS revenue
      FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId"
      WHERE o.status = 'PAID' AND o."paidAt" >= ${gte} AND o."paidAt" < ${lt} AND (${booth}::text IS NULL OR o."boothId" = ${booth}) AND (${ar}::text IS NULL OR (${ar}::text = 'shop' AND o."boothId" IS NULL) OR (${ar}::text = 'event' AND o."boothId" IS NOT NULL)) AND oi.status <> 'CANCELLED'
      GROUP BY oi.name ORDER BY qty DESC, revenue DESC LIMIT 10`,
    prisma.$queryRaw<{ qty: bigint }[]>`
      SELECT COALESCE(SUM(oi.qty), 0) AS qty
      FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId"
      WHERE o.status = 'PAID' AND o."paidAt" >= ${gte} AND o."paidAt" < ${lt} AND (${booth}::text IS NULL OR o."boothId" = ${booth}) AND (${ar}::text IS NULL OR (${ar}::text = 'shop' AND o."boothId" IS NULL) OR (${ar}::text = 'event' AND o."boothId" IS NOT NULL)) AND oi.status <> 'CANCELLED'`,
    prisma.order.findMany({
      where, orderBy: { paidAt: "desc" }, take: 8,
      select: { id: true, no: true, queueNo: true, total: true, payMethod: true, paidAt: true, booth: { select: { prefix: true } }, table: { select: { name: true } }, payments: { select: { method: true } } },
    }),
    // read only: bills cancelled in this period (cancelled-or-refunded bills keep the time they were last touched)
    prisma.order.count({ where: { status: "CANCELLED", updatedAt: { gte, lt }, ...areaWhere, ...(boothId ? { boothId } : {}) } }),
  ]);

  const bills = sum._count;
  const total = sum._sum.total ?? 0;
  return {
    from, to, singleDay,
    bills,
    total,
    itemsSold: Number(sold[0]?.qty ?? 0),
    recent: recent.map((o) => ({
      id: o.id,
      table: o.table?.name ?? null,
      label: o.queueNo != null ? `${o.booth?.prefix ?? ""}${o.queueNo}` : `#${o.no}`,
      paidAt: (o.paidAt ?? new Date()).toISOString(),
      method: o.payments.length > 1 ? ("SPLIT" as const) : o.payMethod,
      total: o.total ?? 0,
    })),
    average: bills ? Math.round(total / bills) : 0,
    discount: sum._sum.discount ?? 0,
    cancelled,
    service: sum._sum.serviceAmount ?? 0,
    /** `count` = bills paid ONLY this way; bills paid in several ways are counted once in `splitBills`, their money sits in each method. */
    byMethod: byMethod.map((m) => ({ method: m.method, count: Number(m.bills), total: Number(m.amount) })),
    splitBills: Number(splitRows[0]?.n ?? 0),
    /** Per booth (null = non-booth sales), with the cash part separated for drawer counting. */
    byBooth: byBooth.map((r) => ({ boothId: r.boothId, bills: r._count, total: r._sum.total ?? 0, cash: cashByBooth.get(r.boothId) ?? 0 })),
    // one day: hours in shop order (02 .. 23, then 00 and 01 at the end); several days: by date
    series: series.map((s) => ({ label: s.label, count: Number(s.count), total: Number(s.total) })).sort((a, b) => (singleDay ? (Number(a.label) - DAY_STARTS_AT + 24) % 24 - ((Number(b.label) - DAY_STARTS_AT + 24) % 24) : a.label < b.label ? -1 : 1)),
    top: top.map((t) => ({ name: t.name, qty: Number(t.qty), revenue: Number(t.revenue) })),
  };
}

/** The restaurant's paid bills of one shop-local day, newest first (for the closing page, where a bill can be taken back). */
export async function shopBillsOn(day: string) {
  const rows = await prisma.order.findMany({
    where: { boothId: null, status: "PAID", paidAt: { gte: dayStart(day), lt: dayStart(addDays(day, 1)) } },
    orderBy: { paidAt: "desc" },
    take: 500,
    select: { id: true, no: true, total: true, paidAt: true, table: { select: { name: true } }, payments: { select: { method: true, amount: true } } },
  });
  return rows.map((o) => ({
    id: o.id, no: o.no, table: o.table?.name ?? null, total: o.total ?? 0, paidAt: (o.paidAt ?? new Date()).toISOString(),
    payments: o.payments.map((p) => ({ method: p.method, amount: p.amount })),
  }));
}
