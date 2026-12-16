import "server-only";
import { prisma } from "./db";
import { DomainError } from "./errors";
import { addDays, dayStart, todayInShop } from "./reports";

/** Cash taken at a booth on one shop-local day (voided bills are not PAID, so they drop out). */
export async function boothCashSales(boothId: string, day: string): Promise<number> {
  const r = await prisma.order.aggregate({
    where: { boothId, status: "PAID", payMethod: "CASH", paidAt: { gte: dayStart(day), lt: dayStart(addDays(day, 1)) } },
    _sum: { total: true },
  });
  return r._sum.total ?? 0;
}

const MAX = 1_000_000_000;
const okAmount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= MAX;

/**
 * Record the closing count of a booth's drawer for today. The expected amount is worked out here from
 * the database, never taken from the browser. Counting again later adds another row; the latest one counts.
 */
export async function saveBoothClose(input: { boothId: string; float: number; counted: number; note?: string | null; staffName?: string | null }) {
  if (!okAmount(input.float) || !okAmount(input.counted)) throw new DomainError("BAD_AMOUNT", "จำนวนเงินไม่ถูกต้อง");
  const booth = await prisma.booth.findUnique({ where: { id: input.boothId }, select: { id: true } });
  if (!booth) throw new DomainError("NOT_FOUND", "ไม่พบบูธนี้");
  const day = todayInShop();
  const cashSales = await boothCashSales(booth.id, day);
  const expected = input.float + cashSales;
  return prisma.boothClose.create({
    data: {
      boothId: booth.id, day, float: input.float, cashSales, expected, counted: input.counted,
      diff: input.counted - expected, staffName: input.staffName ?? null, note: input.note?.trim().slice(0, 200) || null,
    },
  });
}

/** Closing counts for the booth page: today's rows plus the last few days, newest first. */
export async function recentCloses(boothId: string, days = 7) {
  const from = addDays(todayInShop(), -(days - 1));
  return prisma.boothClose.findMany({
    where: { boothId, day: { gte: from } },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
}

/** For the owner's report: the closes inside a date range, optionally for one booth. */
export async function closesBetween(from: string, to: string, boothId?: string) {
  return prisma.boothClose.findMany({
    where: { day: { gte: from, lte: to }, ...(boothId ? { boothId } : {}) },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}
