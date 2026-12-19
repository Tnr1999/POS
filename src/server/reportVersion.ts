import "server-only";
import { prisma } from "./db";
import { todayInShop, type ReportArea } from "./reports";

/**
 * A short fingerprint of everything a report page shows: finished/cancelled bills, the audit trail and the cash counts of ONE area
 * (shop = no booth, event = booths, or a single booth). It changes only when one of those changes, so an open report page can ask
 * "anything new?" with a few bytes instead of re-downloading the page. The shop day is included so a page left open past midnight rolls over.
 */
export async function reportVersion(area: ReportArea, boothId?: string): Promise<string> {
  const boothWhere = boothId ? { boothId } : area === "shop" ? { boothId: null } : { boothId: { not: null } };
  const [orders, audit, closes] = await Promise.all([
    // OPEN bills change all the time and are not in any report, so they are left out.
    prisma.order.aggregate({ where: { status: { not: "OPEN" }, ...boothWhere }, _max: { updatedAt: true }, _count: true }),
    prisma.auditLog.aggregate({ where: { action: { not: "OFFLINE_SALE" }, ...boothWhere }, _max: { at: true }, _count: true }),
    area === "shop"
      ? prisma.shopClose.aggregate({ _max: { createdAt: true }, _count: true })
      : prisma.boothClose.aggregate({ where: boothId ? { boothId } : {}, _max: { createdAt: true }, _count: true }),
  ]);
  return [
    todayInShop(),
    orders._max.updatedAt?.getTime() ?? 0, orders._count,
    audit._max.at?.getTime() ?? 0, audit._count,
    closes._max.createdAt?.getTime() ?? 0, closes._count,
  ].join(".");
}
