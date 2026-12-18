import "server-only";
import { prisma, type Tx } from "./db";
import { addDays, dayStart, todayInShop } from "./reports";

/** Who did it. `id` is null for the owner signed in with the shop password; `name` null when nobody is named. */
export type Actor = { id: string | null; name: string | null };
export type AuditAction = "VOID" | "REFUND" | "CANCEL_ORDER" | "CANCEL_ITEM" | "DISCOUNT" | "OFFLINE_REPRICED" | "OFFLINE_OVERSELL" | "OFFLINE_DUP_TICKET" | "OFFLINE_SALE" | "OFFLINE_OTHER_DEVICE";

/** What a person recognises a bill by: queue label at a booth, the table (or takeaway number) in the restaurant. */
export async function orderLabel(tx: Tx, orderId: string): Promise<{ label: string; boothId: string | null }> {
  const o = await tx.order.findUnique({ where: { id: orderId }, select: { no: true, queueNo: true, boothId: true, booth: { select: { prefix: true } }, table: { select: { name: true } } } });
  if (!o) return { label: "", boothId: null };
  const label = o.boothId ? `${o.booth?.prefix ?? ""}${o.queueNo ?? ""}` : (o.table?.name ?? `กลับบ้าน #${o.no}`);
  return { label, boothId: o.boothId };
}

/** One line in the trail, written inside the same transaction as the action it records. */
export async function writeAudit(tx: Tx, d: { action: AuditAction; orderId: string; by?: Actor | null; amount?: number | null; reason?: string | null; label?: string }) {
  const { label, boothId } = await orderLabel(tx, d.orderId);
  await tx.auditLog.create({
    data: {
      action: d.action, orderId: d.orderId, boothId,
      staffId: d.by?.id ?? null, staffName: d.by?.name ?? null,
      label: (d.label ? `${label} · ${d.label}` : label) || null, amount: d.amount ?? null,
      reason: d.reason?.trim().slice(0, 100) || null,
    },
  });
}

/**
 * Remember which slip number an offline sale carried, and say whether another bill of the same booth and day already carried it
 * (two devices set to the same device number). The memo rows are bookkeeping and are kept out of the audit list; a clash is written as a visible row.
 */
export async function noteOfflineTicket(tx: Tx, orderId: string, ticket: string, at: Date, by?: Actor | null): Promise<boolean> {
  const { boothId } = await orderLabel(tx, orderId);
  const clash = await tx.auditLog.findFirst({ where: { action: "OFFLINE_SALE", boothId, label: ticket, at: { gte: dayStart(todayInShop(at)), lt: dayStart(addDays(todayInShop(at), 1)) }, orderId: { not: orderId } }, select: { id: true } });
  await tx.auditLog.create({ data: { action: "OFFLINE_SALE", orderId, boothId, label: ticket, at } });
  if (clash) await writeAudit(tx, { action: "OFFLINE_DUP_TICKET", orderId, by, label: ticket, reason: `เลขใบ ${ticket} ซ้ำกับอีกบิล (เครื่องตั้งเลขเครื่องซ้ำ?)` });
  return !!clash;
}

/** The cashier-facing warnings already recorded for an offline sale (so a re-sent sale gets the same notice as the first answer). */
export async function offlineNoticeFor(orderId: string): Promise<string | undefined> {
  const rows = await prisma.auditLog.findMany({ where: { orderId, action: { in: ["OFFLINE_OVERSELL", "OFFLINE_DUP_TICKET"] } }, orderBy: { at: "asc" }, select: { reason: true } });
  const text = rows.map((r) => r.reason).filter(Boolean).join(" · ");
  return text || undefined;
}

/** Sensitive actions inside a date range, newest first. `area`: shop = no booth, event = any booth; `boothId` narrows to one booth. */
export async function auditBetween(from: string, to: string, boothId?: string, area?: "shop" | "event") {
  return prisma.auditLog.findMany({
    where: {
      at: { gte: dayStart(from), lt: dayStart(addDays(to, 1)) },
      action: { not: "OFFLINE_SALE" },
      ...(boothId ? { boothId } : area === "shop" ? { boothId: null } : area === "event" ? { boothId: { not: null } } : {}),
    },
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
