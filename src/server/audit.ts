import "server-only";
import { prisma, type Tx } from "./db";
import { addDays, dayStart } from "./reports";

/** Who did it. `id` is null for the owner signed in with the shop password; `name` null when nobody is named. */
export type Actor = { id: string | null; name: string | null };
export type AuditAction = "VOID" | "REFUND" | "CANCEL_ORDER" | "CANCEL_ITEM" | "DISCOUNT";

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

/** Sensitive actions inside a date range, newest first. `area`: shop = no booth, event = any booth; `boothId` narrows to one booth. */
export async function auditBetween(from: string, to: string, boothId?: string, area?: "shop" | "event") {
  return prisma.auditLog.findMany({
    where: {
      at: { gte: dayStart(from), lt: dayStart(addDays(to, 1)) },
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
