import "server-only";
import { prisma } from "./db";
import { addDays, dayStart } from "./reports";

/** Cancelled bills (and later other sensitive actions) inside a date range, newest first. */
export async function auditBetween(from: string, to: string, boothId?: string) {
  return prisma.auditLog.findMany({
    where: { at: { gte: dayStart(from), lt: dayStart(addDays(to, 1)) }, ...(boothId ? { boothId } : {}) },
    orderBy: { at: "desc" },
    take: 100,
  });
}

/** Paid, still-valid bills and money per person for a date range (booths only, so the shop stays separate). */
export async function salesByPerson(from: string, to: string, boothId?: string) {
  const rows = await prisma.order.groupBy({
    by: ["soldByName"],
    where: {
      boothId: boothId ?? { not: null },
      status: "PAID",
      paidAt: { gte: dayStart(from), lt: dayStart(addDays(to, 1)) },
    },
    _sum: { total: true },
    _count: true,
  });
  return rows
    .map((r) => ({ name: r.soldByName, bills: r._count, total: r._sum.total ?? 0 }))
    .sort((a, b) => b.total - a.total);
}
