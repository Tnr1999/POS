import "server-only";
import type { ItemSource, ItemStatus, OrderType, PayMethod } from "@/generated/prisma/client";
import { OptionError, readOptions, resolvePicks, type OptionGroup, type Pick } from "@/lib/options";
import { calcTotals } from "@/lib/totals";
import { prisma, type Tx } from "./db";
import { DomainError } from "./errors";
import { todayInShop } from "./reports";
import { getShop } from "./shop";

/** `picks` = chosen menu options (booth items only); see src/lib/options.ts. */
export type Line = { menuItemId: string; qty: number; note?: string | null; picks?: Pick[] };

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
  /** Booth sale: always a new takeaway order with the next queue number of that booth today. */
  boothId?: string;
  /** Status the new lines start in. Booth items are handed over at once, so SERVED. */
  itemStatus?: ItemStatus;
  /** Who rang it up (only when staff PINs are in use). Stored on a new order. */
  soldBy?: { id: string; name: string } | null;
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
    const picks = (l.picks ?? []).slice(0, 20).map((p) => ({ group: String(p.group).slice(0, 40), choice: String(p.choice).slice(0, 40) }));
    return { menuItemId: l.menuItemId, qty: l.qty, note, picks };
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

/** The body of placeOrder, usable inside a larger transaction (see boothSale). */
export async function placeInTx(tx: Tx, input: PlaceInput, lines: Line[]): Promise<string> {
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
    let booth: { boothId: string; queueDay: string; queueNo: number } | null = null;
    if (input.boothId) {
      const b = await tx.booth.findUnique({ where: { id: input.boothId }, select: { id: true, active: true } });
      if (!b || !b.active) throw new DomainError("NOT_FOUND", "ไม่พบบูธนี้หรือปิดอยู่");
      // One queue per booth per day. The lock is held to commit, so numbers never collide or skip.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"booth-queue:" + b.id}))`;
      const queueDay = todayInShop();
      const last = await tx.order.aggregate({ where: { boothId: b.id, queueDay }, _max: { queueNo: true } });
      booth = { boothId: b.id, queueDay, queueNo: (last._max.queueNo ?? 0) + 1 };
    }
    const created = await tx.order.create({
      data: {
        type: input.tableId ? "DINE_IN" : (input.type ?? "TAKEAWAY"),
        tableId: input.tableId ?? null,
        note: input.note?.trim().slice(0, 200) || null,
        soldById: input.soldBy?.id ?? null,
        soldByName: input.soldBy?.name ?? null,
        ...(booth ?? {}),
      },
      select: { id: true },
    });
    orderId = created.id;
  }

  // 2. Take stock - rows in a fixed order so concurrent orders can't deadlock.
  const wanted = new Map<string, number>();
  for (const l of lines) wanted.set(l.menuItemId, (wanted.get(l.menuItemId) ?? 0) + l.qty);
  const snapshot = new Map<string, { name: string; price: number; options: OptionGroup[] }>();

  for (const id of [...wanted.keys()].sort()) {
    const qty = wanted.get(id)!;
    const mi = await tx.menuItem.findUnique({
      where: { id },
      select: { name: true, price: true, active: true, trackStock: true, boothId: true, options: true },
    });
    if (!mi || !mi.active) throw new DomainError("ITEM_UNAVAILABLE", "เมนูนี้ไม่มีแล้ว", { menuItemId: id });
    if (input.boothId && mi.boothId !== input.boothId) throw new DomainError("ITEM_UNAVAILABLE", `${mi.name} ไม่ได้ขายที่บูธนี้`, { menuItemId: id });
    if (mi.trackStock) {
      const taken = await tx.menuItem.updateMany({
        where: { id, stock: { gte: qty } },
        data: { stock: { decrement: qty } },
      });
      if (taken.count === 0) throw new DomainError("SOLD_OUT", `${mi.name} หมดแล้ว`, { menuItemId: id });
      await moveStock(tx, id, -qty, "SALE", orderId);
    }
    snapshot.set(id, { name: mi.name, price: mi.price, options: input.boothId ? readOptions(mi.options) : [] });
  }

  // 3. Price each line (base + chosen options) and write them. The chosen options are kept in the line's note.
  const priced = lines.map((l) => {
    const s = snapshot.get(l.menuItemId)!;
    try {
      const o = resolvePicks(s.options, input.boothId ? (l.picks ?? []) : []);
      return { price: Math.max(0, s.price + o.delta), note: [o.label, l.note].filter(Boolean).join(" · ").slice(0, 200) || null };
    } catch (e) {
      if (e instanceof OptionError) throw new DomainError("INVALID", `${s.name}: ${e.message}`, { menuItemId: l.menuItemId });
      throw e;
    }
  });
  await tx.orderItem.createMany({
    data: lines.map((l, i) => ({
      orderId: orderId!,
      menuItemId: l.menuItemId,
      name: snapshot.get(l.menuItemId)!.name,
      price: priced[i].price,
      qty: l.qty,
      note: priced[i].note,
      source: input.source,
      ...(input.itemStatus ? { status: input.itemStatus } : {}),
      submissionKey: input.submissionId ? `${input.submissionId}:${i}` : null,
    })),
  });
  await tx.order.update({ where: { id: orderId }, data: {} }); // bump updatedAt
  return orderId;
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
    const orderId = await prisma.$transaction((tx) => placeInTx(tx, input, lines));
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

// PENDING -> PREPARING -> READY (waiting to be carried out) -> SERVED, one step at a time in both directions.
const FORWARD: Partial<Record<ItemStatus, ItemStatus>> = { PENDING: "PREPARING", PREPARING: "READY", READY: "SERVED" };
const BACKWARD: Partial<Record<ItemStatus, ItemStatus>> = { PREPARING: "PENDING", READY: "PREPARING", SERVED: "READY" };
/** Lines that are not yet on the customer's table: still cancellable. */
const UNSERVED: ItemStatus[] = ["PENDING", "PREPARING", "READY"];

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
      where: { id: itemId, status: { in: UNSERVED } },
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
      where: { orderId, status: { in: UNSERVED } },
      select: { id: true, menuItemId: true, qty: true },
    });
    for (const it of live) await restore(tx, it.menuItemId, it.qty, orderId);
    await tx.orderItem.updateMany({ where: { orderId, status: { in: UNSERVED } }, data: { status: "CANCELLED" } });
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

export async function payInTx(tx: Tx, orderId: string, input: PayInput): Promise<PayResult> {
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
      total: t.total,
      received,
      change: received - t.total,
    },
  });
  return { orderId, alreadyPaid: false, total: t.total, change: received - t.total };
}

export async function payOrder(orderId: string, input: PayInput): Promise<PayResult> {
  return prisma.$transaction((tx) => payInTx(tx, orderId, input));
}


export type BoothSaleInput = {
  boothId: string;
  lines: Line[];
  method: PayMethod;
  discount?: number;
  received?: number;
  /** One press of "รับเงิน". A retry with the same id returns the same sale. */
  submissionId: string;
  soldBy?: { id: string; name: string } | null;
};
export type BoothSaleResult = PayResult & { queueNo: number; queueLabel: string; duplicate: boolean };

async function saleOf(orderId: string, duplicate: boolean): Promise<BoothSaleResult> {
  const o = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { total: true, change: true, queueNo: true, booth: { select: { prefix: true } } },
  });
  const queueNo = o.queueNo ?? 0;
  return {
    orderId, alreadyPaid: duplicate, duplicate, total: o.total ?? 0, change: o.change ?? 0,
    queueNo, queueLabel: `${o.booth?.prefix ?? ""}${queueNo}`,
  };
}

/**
 * A walk-up sale at a booth: take stock, number the queue and take the money in
 * ONE transaction. Either the whole sale happens or nothing does - an
 * underpaid or sold-out attempt leaves no half-open bill and no lost stock.
 */
export async function boothSale(input: BoothSaleInput): Promise<BoothSaleResult> {
  const lines = cleanLines(input.lines);
  const prior = async () => {
    const hit = await prisma.orderItem.findFirst({
      where: { submissionKey: { startsWith: input.submissionId + ":" } },
      select: { orderId: true },
    });
    return hit ? saleOf(hit.orderId, true) : null;
  };
  const again = await prior();
  if (again) return again;

  try {
    const orderId = await prisma.$transaction(async (tx) => {
      const id = await placeInTx(
        tx,
        { boothId: input.boothId, type: "TAKEAWAY", lines, source: "STAFF", submissionId: input.submissionId, itemStatus: "SERVED", soldBy: input.soldBy },
        lines,
      );
      await payInTx(tx, id, { method: input.method, discount: input.discount, received: input.received });
      return id;
    });
    return saleOf(orderId, false);
  } catch (e) {
    if (isUniqueViolation(e)) {
      const hit = await prior();
      if (hit) return hit;
    }
    throw e;
  }
}

export type VoidInput = { orderId: string; reason?: string | null; by?: { id: string; name: string } | null };

/**
 * Take back a paid booth bill (wrong item, customer changed their mind): the bill
 * is marked cancelled so it drops out of every total, and tracked stock returns.
 * The record stays; nothing is deleted - and who did it, and why, is written to the
 * audit log in the same transaction.
 */
export async function voidBoothOrder(input: VoidInput | string): Promise<boolean> {
  const { orderId, reason, by } = typeof input === "string" ? { orderId: input, reason: null, by: null } : input;
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ status: string; boothId: string | null }[]>`SELECT status::text AS status, "boothId" FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    if (rows[0]?.status !== "PAID" || !rows[0].boothId) return false;
    const live = await tx.orderItem.findMany({
      where: { orderId, status: { not: "CANCELLED" } },
      select: { menuItemId: true, qty: true },
    });
    for (const it of live) await restore(tx, it.menuItemId, it.qty, orderId);
    await tx.orderItem.updateMany({ where: { orderId, status: { not: "CANCELLED" } }, data: { status: "CANCELLED" } });
    const o = await tx.order.update({
      where: { id: orderId },
      data: { status: "CANCELLED", note: "ยกเลิกหลังรับเงิน" },
      select: { total: true, queueNo: true, booth: { select: { prefix: true } } },
    });
    await tx.auditLog.create({
      data: {
        action: "VOID", orderId, boothId: rows[0].boothId,
        staffId: by?.id ?? null, staffName: by?.name ?? null,
        label: `${o.booth?.prefix ?? ""}${o.queueNo ?? ""}`, amount: o.total ?? 0,
        reason: reason?.trim().slice(0, 100) || null,
      },
    });
    return true;
  });
}
