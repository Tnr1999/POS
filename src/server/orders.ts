import "server-only";
import type { ItemSource, ItemStatus, OrderType, PayMethod } from "@/generated/prisma/client";
import { calcTotals } from "@/lib/totals";
import { prisma, type Tx } from "./db";
import { DomainError } from "./errors";
import { getShop } from "./shop";

export type Line = { menuItemId: string; qty: number; note?: string | null };

export type PlaceInput = {
  /** Add to this existing OPEN order... */
  orderId?: string;
  /** ...or to the OPEN order of this table (created if there is none)... */
  tableId?: string | null;
  /** ...or start a takeaway order. */
  type?: OrderType;
  lines: Line[];
  source: ItemSource;
  note?: string | null;
  /** Client-generated id of one "submit" press. A retry with the same id is a no-op. */
  submissionId?: string;
};

const MAX_LINES = 40;
const MAX_QTY = 99;

function cleanLines(lines: Line[]): Line[] {
  if (lines.length === 0) throw new DomainError("EMPTY", "ยังไม่ได้เลือกรายการ");
  if (lines.length > MAX_LINES) throw new DomainError("TOO_MANY", "รายการมากเกินไป แบ่งสั่งเป็นหลายรอบ");
  return lines.map((l) => {
    if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > MAX_QTY) {
      throw new DomainError("BAD_QTY", "จำนวนไม่ถูกต้อง");
    }
    const note = l.note?.trim().slice(0, 120) || null;
    return { menuItemId: l.menuItemId, qty: l.qty, note };
  });
}

/** Lock the order row until commit; true only if it is still OPEN afterwards. */
async function lockIfOpen(tx: Tx, orderId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ status: string }[]>`SELECT status::text AS status FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
  return rows[0]?.status === "OPEN";
}

async function moveStock(tx: Tx, menuItemId: string, delta: number, reason: "SALE" | "RESTORE" | "RESTOCK" | "ADJUST", orderId?: string, note?: string) {
  const after = await tx.menuItem.findUnique({ where: { id: menuItemId }, select: { stock: true } });
  await tx.stockMovement.create({
    data: { menuItemId, reason, delta, balance: after?.stock ?? 0, orderId, note },
  });
}

function isUniqueViolation(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";
}

/**
 * Add items to an order - the single entry point for staff, the walk-in form
 * and the customer's QR page.
 *
 * Guarantees, all enforced inside one transaction:
 *  - stock is decremented atomically (`stock >= qty` in the WHERE), so two
 *    people ordering the last portion at once can't both get it;
 *  - one OPEN order per table (advisory lock + a partial unique index);
 *  - a retried submission (same `submissionId`) never creates duplicates.
 */
export async function placeOrder(input: PlaceInput): Promise<{ orderId: string; duplicate: boolean }> {
  const lines = cleanLines(input.lines);

  if (input.submissionId) {
    const prior = await prisma.orderItem.findFirst({
      where: { submissionKey: { startsWith: input.submissionId + ":" } },
      select: { orderId: true },
    });
    if (prior) return { orderId: prior.orderId, duplicate: true };
  }

  try {
    const orderId = await prisma.$transaction(async (tx) => {
      // 1. Find or create the order this goes onto.
      let orderId: string | null = null;

      if (input.orderId) {
        if (!(await lockIfOpen(tx, input.orderId))) throw new DomainError("ORDER_CLOSED", "บิลนี้ปิดไปแล้ว");
        orderId = input.orderId;
      } else if (input.tableId) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"table-order:" + input.tableId}))`;
        const table = await tx.table.findUnique({ where: { id: input.tableId }, select: { id: true } });
        if (!table) throw new DomainError("TABLE_NOT_FOUND", "ไม่พบโต๊ะนี้");
        const open = await tx.order.findFirst({ where: { tableId: input.tableId, status: "OPEN" }, select: { id: true } });
        if (open && (await lockIfOpen(tx, open.id))) orderId = open.id;
        // (If the open order was paid while we waited for the lock, start a fresh one.)
      }

      if (!orderId) {
        const created = await tx.order.create({
          data: {
            type: input.tableId ? "DINE_IN" : (input.type ?? "TAKEAWAY"),
            tableId: input.tableId ?? null,
            note: input.note?.trim().slice(0, 200) || null,
          },
          select: { id: true },
        });
        orderId = created.id;
      }

      // 2. Take stock - rows in a fixed order so concurrent orders can't deadlock.
      const wanted = new Map<string, number>();
      for (const l of lines) wanted.set(l.menuItemId, (wanted.get(l.menuItemId) ?? 0) + l.qty);
      const snapshot = new Map<string, { name: string; price: number }>();

      for (const id of [...wanted.keys()].sort()) {
        const qty = wanted.get(id)!;
        const mi = await tx.menuItem.findUnique({
          where: { id },
          select: { name: true, price: true, active: true, trackStock: true },
        });
        if (!mi || !mi.active) throw new DomainError("ITEM_UNAVAILABLE", "เมนูนี้ไม่มีแล้ว", { menuItemId: id });
        if (mi.trackStock) {
          const taken = await tx.menuItem.updateMany({
            where: { id, stock: { gte: qty } },
            data: { stock: { decrement: qty } },
          });
          if (taken.count === 0) throw new DomainError("SOLD_OUT", `${mi.name} หมดแล้ว`, { menuItemId: id });
          await moveStock(tx, id, -qty, "SALE", orderId);
        }
        snapshot.set(id, { name: mi.name, price: mi.price });
      }

      // 3. Write the lines.
      await tx.orderItem.createMany({
        data: lines.map((l, i) => ({
          orderId: orderId!,
          menuItemId: l.menuItemId,
          name: snapshot.get(l.menuItemId)!.name,
          price: snapshot.get(l.menuItemId)!.price,
          qty: l.qty,
          note: l.note,
          source: input.source,
          submissionKey: input.submissionId ? `${input.submissionId}:${i}` : null,
        })),
      });
      await tx.order.update({ where: { id: orderId }, data: {} }); // bump updatedAt
      return orderId;
    });
    return { orderId, duplicate: false };
  } catch (e) {
    // Two identical submissions raced: the loser hits the unique key. Treat as success.
    if (isUniqueViolation(e) && input.submissionId) {
      const prior = await prisma.orderItem.findFirst({
        where: { submissionKey: { startsWith: input.submissionId + ":" } },
        select: { orderId: true },
      });
      if (prior) return { orderId: prior.orderId, duplicate: true };
    }
    throw e;
  }
}

const FORWARD: Partial<Record<ItemStatus, ItemStatus>> = { PENDING: "PREPARING", PREPARING: "SERVED" };
const BACKWARD: Partial<Record<ItemStatus, ItemStatus>> = { PREPARING: "PENDING", SERVED: "PREPARING" };

/**
 * Move an item one step. `from` is the status the person saw on screen; if it
 * has changed meanwhile (someone else tapped first) nothing happens and false
 * is returned - so a double tap can never skip a step.
 */
export async function stepItem(itemId: string, from: ItemStatus, dir: "forward" | "back" = "forward"): Promise<boolean> {
  const to = (dir === "forward" ? FORWARD : BACKWARD)[from];
  if (!to) return false;
  const r = await prisma.orderItem.updateMany({
    where: { id: itemId, status: from, order: { status: { in: ["OPEN", "PAID"] } } },
    data: { status: to },
  });
  return r.count === 1;
}

/** Cancel one not-yet-served line and give its stock back. */
export async function cancelItem(itemId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const item = await tx.orderItem.findUnique({
      where: { id: itemId },
      select: { id: true, orderId: true, menuItemId: true, qty: true, status: true },
    });
    if (!item || !(await lockIfOpen(tx, item.orderId))) return false;
    const r = await tx.orderItem.updateMany({
      where: { id: itemId, status: { in: ["PENDING", "PREPARING"] } },
      data: { status: "CANCELLED" },
    });
    if (r.count === 0) return false;
    await restore(tx, item.menuItemId, item.qty, item.orderId);
    await tx.order.update({ where: { id: item.orderId }, data: {} });
    return true;
  });
}

async function restore(tx: Tx, menuItemId: string | null, qty: number, orderId: string) {
  if (!menuItemId) return;
  const mi = await tx.menuItem.findUnique({ where: { id: menuItemId }, select: { trackStock: true } });
  if (!mi?.trackStock) return;
  await tx.menuItem.update({ where: { id: menuItemId }, data: { stock: { increment: qty } } });
  await moveStock(tx, menuItemId, qty, "RESTORE", orderId);
}

/** Cancel a whole open order. Lines already served stay on record, unrestored. */
export async function cancelOrder(orderId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    if (!(await lockIfOpen(tx, orderId))) return false;
    const live = await tx.orderItem.findMany({
      where: { orderId, status: { in: ["PENDING", "PREPARING"] } },
      select: { id: true, menuItemId: true, qty: true },
    });
    for (const it of live) await restore(tx, it.menuItemId, it.qty, orderId);
    await tx.orderItem.updateMany({ where: { orderId, status: { in: ["PENDING", "PREPARING"] } }, data: { status: "CANCELLED" } });
    await tx.order.update({ where: { id: orderId }, data: { status: "CANCELLED" } });
    return true;
  });
}

export type PayInput = {
  method: PayMethod;
  /** satang */
  discount?: number;
  /** satang handed over; only meaningful for CASH */
  received?: number;
};

/**
 * Close the bill. The totals are computed here, from the database - never
 * trusted from the browser - and frozen onto the order.
 * Paying an already-paid order is a harmless no-op (double tap, retry).
 */
export type PayResult = { orderId: string; alreadyPaid: boolean; total: number; change: number };

export async function payOrder(orderId: string, input: PayInput): Promise<PayResult> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ status: string; total: number | null; change: number | null }[]>`SELECT status::text AS status, "total", "change" FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const status = rows[0]?.status;
    if (!status) throw new DomainError("ORDER_NOT_FOUND", "ไม่พบบิลนี้");
    if (status === "PAID") return { orderId, alreadyPaid: true, total: rows[0].total ?? 0, change: rows[0].change ?? 0 };
    if (status !== "OPEN") throw new DomainError("ORDER_CLOSED", "บิลนี้ถูกยกเลิกแล้ว");

    const items = await tx.orderItem.findMany({
      where: { orderId, status: { not: "CANCELLED" } },
      select: { price: true, qty: true },
    });
    if (items.length === 0) throw new DomainError("EMPTY", "บิลนี้ไม่มีรายการ");

    const shop = await getShop(tx);
    const t = calcTotals({
      lines: items,
      discount: input.discount,
      serviceBp: shop.serviceBp,
      vatBp: shop.vatBp,
      vatIncluded: shop.vatIncluded,
    });

    let received = t.total;
    if (input.method === "CASH") {
      received = input.received ?? t.total;
      if (!Number.isInteger(received) || received < 0) throw new DomainError("BAD_AMOUNT", "จำนวนเงินไม่ถูกต้อง");
      if (received < t.total) throw new DomainError("UNDERPAID", "รับเงินไม่ครบ");
    }

    await tx.order.update({
      where: { id: orderId },
      data: {
        status: "PAID",
        paidAt: new Date(),
        payMethod: input.method,
        subtotal: t.subtotal,
        discount: t.discount,
        serviceBp: shop.serviceBp,
        serviceAmount: t.serviceAmount,
        vatBp: shop.vatBp,
        vatIncluded: shop.vatIncluded,
        vatAmount: t.vatAmount,
        total: t.total,
        received,
        change: received - t.total,
      },
    });
    return { orderId, alreadyPaid: false, total: t.total, change: received - t.total };
  });
}
