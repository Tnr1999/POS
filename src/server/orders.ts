import { MAX_CASH_RECEIVED } from "@/lib/cashLimit";
import "server-only";
import type { ItemSource, ItemStatus, OrderType, PayMethod } from "@/generated/prisma/client";
import { OptionError, readOptions, resolvePicks, type OptionGroup, type Pick } from "@/lib/options";
import { calcTotals } from "@/lib/totals";
import { noteOfflineTicket, offlineNoticeFor, writeAudit, type Actor } from "./audit";
import { prisma, type Tx } from "./db";
import { DomainError, isDomainError } from "./errors";
import { todayInShop } from "./reports";
import { getShop } from "./shop";
import { closeSessionsTx, ensureSessionTx, lockTables } from "./tableSession";

/** `picks` = chosen menu options (booth items only); see src/lib/options.ts. */
export type Line = { menuItemId: string; qty: number; note?: string | null; picks?: Pick[]; /** only for an offline sale being saved at the price actually charged */ unit?: number };

export type PlaceInput = {
  /** Offline sale being booked at the prices the device charged (each line's `unit`). */
  chargedPrices?: boolean;
  /** Filled in for an offline sale: what the stock could not cover. */
  shortfalls?: { name: string; qty: number }[];
  /** Add to this existing OPEN order... */
  orderId?: string;
  /** ...or to the OPEN order of this table (created if there is none)... */
  tableId?: string | null;
  /** ...or a customer at the table: the sitting their QR belongs to. Closed (paid, cancelled, table closed) = SESSION_CLOSED, checked inside the transaction. */
  sessionId?: string;
  /** ...or start a takeaway order. */
  type?: OrderType;
  lines: Line[];
  source: ItemSource;
  note?: string | null;
  /** QR page: the open bill this page was showing. If the table's open bill is not that one (it was closed, or another party sat down), nothing is added. */
  expectOpenOrderId?: string;
  /** Client-generated id of one "submit" press. A retry with the same id is a no-op. */
  submissionId?: string;
  /** Booth sale: always a new takeaway order with the next queue number of that booth today. */
  boothId?: string;
  /** Status the new lines start in. Booth items are handed over at once, so SERVED. */
  itemStatus?: ItemStatus;
  /** Who rang it up (only when staff PINs are in use). Stored on a new order. */
  soldBy?: { id: string; name: string } | null;
  /**
   * A sale made while the device had no connection and sent later: the goods are already handed over,
   * so a sold-out or since-hidden dish must not undo it (stock may go below zero and says so).
   */
  lenient?: boolean;
  /** When the sale really happened (offline sales). Decides the order's time and which day's queue it joins. */
  at?: Date;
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
    const unit = Number.isInteger(l.unit) && l.unit! >= 0 && l.unit! <= 100_000_000 ? l.unit : undefined;
    return { menuItemId: l.menuItemId, qty: l.qty, note, picks, ...(unit !== undefined ? { unit } : {}) };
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
  let tableId: string | null = input.tableId ?? null;

  if (input.orderId) {
    if (!(await lockIfOpen(tx, input.orderId))) throw new DomainError("ORDER_CLOSED", "บิลนี้ปิดไปแล้ว");
    orderId = input.orderId;
  } else if (input.tableId || input.sessionId) {
    if (input.sessionId) {
      const s0 = await tx.tableSession.findUnique({ where: { id: input.sessionId }, select: { tableId: true } });
      if (!s0) throw new DomainError("SESSION_CLOSED", "โต๊ะเพิ่งปิด รายการนี้ยังไม่ได้ส่งเข้าครัว");
      tableId = s0.tableId;
    }
    await lockTables(tx, [tableId!]);
    if (input.sessionId) {
      // read AFTER the table lock: a payment that holds it has closed the session by now
      const s = await tx.tableSession.findUnique({ where: { id: input.sessionId }, select: { tableId: true, closedAt: true } });
      if (!s || s.closedAt || s.tableId !== tableId) throw new DomainError("SESSION_CLOSED", "โต๊ะเพิ่งปิด รายการนี้ยังไม่ได้ส่งเข้าครัว");
    }
    const table = await tx.table.findUnique({ where: { id: tableId! }, select: { id: true } });
    if (!table) throw new DomainError("TABLE_NOT_FOUND", "ไม่พบโต๊ะนี้");
    if (!input.sessionId) await ensureSessionTx(tx, tableId!, input.soldBy?.name); // staff ordering for a table nobody opened
    const open = await tx.order.findFirst({ where: { tableId: tableId!, status: "OPEN" }, select: { id: true } });
    if (open && (await lockIfOpen(tx, open.id))) orderId = open.id;
    // (If the open order was paid while we waited for the lock, start a fresh one.)
    if (input.expectOpenOrderId && orderId !== input.expectOpenOrderId) throw new DomainError("ORDER_CLOSED", "บิลของโต๊ะนี้ปิดแล้ว");
  }

  if (!orderId) {
    let booth: { boothId: string; queueDay: string; queueNo: number } | null = null;
    if (input.boothId) {
      const b = await tx.booth.findUnique({ where: { id: input.boothId }, select: { id: true, active: true } });
      if (!b || !b.active) throw new DomainError("NOT_FOUND", "ไม่พบบูธนี้หรือปิดอยู่");
      // One queue per booth per day. The lock is held to commit, so numbers never collide or skip.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"booth-queue:" + b.id}))`;
      const queueDay = todayInShop(input.at);
      const last = await tx.order.aggregate({ where: { boothId: b.id, queueDay }, _max: { queueNo: true } });
      booth = { boothId: b.id, queueDay, queueNo: (last._max.queueNo ?? 0) + 1 };
    }
    const created = await tx.order.create({
      data: {
        type: tableId ? "DINE_IN" : (input.type ?? "TAKEAWAY"),
        tableId,
        note: input.note?.trim().slice(0, 200) || null,
        soldById: input.soldBy?.id ?? null,
        ...(input.at ? { createdAt: input.at } : {}),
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
    if (!mi || (!mi.active && !input.lenient)) throw new DomainError("ITEM_UNAVAILABLE", "เมนูนี้ไม่มีแล้ว", { menuItemId: id });
    if (input.boothId && mi.boothId !== input.boothId) throw new DomainError("ITEM_UNAVAILABLE", `${mi.name} ไม่ได้ขายที่บูธนี้`, { menuItemId: id });
    if (mi.trackStock) {
      if (input.lenient) {
        // A sale made offline: the goods are already in the customer's hands, so it must be booked even if the stock ran out meanwhile.
        // The database never lets stock go below zero, so take what is left and record the shortfall in the movement note.
        const [row] = await tx.$queryRaw<{ stock: number }[]>`SELECT stock FROM "MenuItem" WHERE id = ${id} FOR UPDATE`;
        const took = Math.min(Math.max(row?.stock ?? 0, 0), qty);
        if (took > 0) await tx.menuItem.update({ where: { id }, data: { stock: { decrement: took } } });
        await moveStock(tx, id, -took, "SALE", orderId, took < qty ? `ขายตอนออฟไลน์ เกินสต็อก ${qty - took} ชิ้น` : "ขายตอนออฟไลน์");
        if (took < qty) input.shortfalls?.push({ name: mi.name, qty: qty - took });
      } else {
        const taken = await tx.menuItem.updateMany({ where: { id, stock: { gte: qty } }, data: { stock: { decrement: qty } } });
        if (taken.count === 0) throw new DomainError("SOLD_OUT", `${mi.name} หมดแล้ว`, { menuItemId: id });
        await moveStock(tx, id, -qty, "SALE", orderId);
      }
    }
    snapshot.set(id, { name: mi.name, price: mi.price, options: input.boothId ? readOptions(mi.options) : [] });
  }

  // 3. Price each line (base + chosen options) and write them. The chosen options are kept in the line's note.
  const priced = lines.map((l) => {
    const s = snapshot.get(l.menuItemId)!;
    try {
      const o = resolvePicks(s.options, input.boothId ? (l.picks ?? []) : []);
      return { price: input.chargedPrices && l.unit !== undefined ? l.unit : Math.max(0, s.price + o.delta), note: [o.label, l.note].filter(Boolean).join(" · ").slice(0, 200) || null };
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

/** The device clock is trusted for WHEN an offline sale happened, but not into the future or more than 3 days back. */
export function soldAt(ms: number, now = Date.now()): Date {
  return ms > now + 5 * 60_000 || ms < now - 3 * 86_400_000 ? new Date(now) : new Date(ms);
}

/** Cancel one not-yet-served line and give its stock back. */
export async function cancelItem(itemId: string, by?: Actor | null): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const item = await tx.orderItem.findUnique({
      where: { id: itemId },
      select: { id: true, orderId: true, menuItemId: true, qty: true, status: true, name: true, price: true },
    });
    if (!item || !(await lockIfOpen(tx, item.orderId))) return false;
    const r = await tx.orderItem.updateMany({
      where: { id: itemId, status: { in: UNSERVED } },
      data: { status: "CANCELLED" },
    });
    if (r.count === 0) return false;
    await restore(tx, item.menuItemId, item.qty, item.orderId);
    await tx.order.update({ where: { id: item.orderId }, data: {} });
    await writeAudit(tx, { action: "CANCEL_ITEM", orderId: item.orderId, by, amount: item.price * item.qty, label: `${item.name}${item.qty > 1 ? ` ×${item.qty}` : ""}` });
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
export async function cancelOrder(orderId: string, by?: Actor | null): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const pre = await tx.order.findUnique({ where: { id: orderId }, select: { tableId: true } });
    if (pre?.tableId) await lockTables(tx, [pre.tableId]); // table lock first, then the bill
    if (!(await lockIfOpen(tx, orderId))) return false;
    if (pre?.tableId && (await tx.order.findUnique({ where: { id: orderId }, select: { tableId: true } }))?.tableId !== pre.tableId) throw new DomainError("INVALID", "บิลนี้ถูกย้ายโต๊ะ ลองอีกครั้ง");
    const live = await tx.orderItem.findMany({
      where: { orderId, status: { in: UNSERVED } },
      select: { id: true, menuItemId: true, qty: true, price: true },
    });
    for (const it of live) await restore(tx, it.menuItemId, it.qty, orderId);
    await tx.orderItem.updateMany({ where: { orderId, status: { in: UNSERVED } }, data: { status: "CANCELLED" } });
    await tx.order.update({ where: { id: orderId }, data: { status: "CANCELLED" } });
    if (pre?.tableId) await closeSessionsTx(tx, pre.tableId, "CANCELLED");
    await writeAudit(tx, { action: "CANCEL_ORDER", orderId, by, amount: live.reduce((s, i) => s + i.price * i.qty, 0) });
    return true;
  });
}

/** One slice of a payment. `amount` settles that much of the bill; cash may be `received` above it (change is given back). */
export type PayPart = { method: PayMethod; amount: number; received?: number };

export type PayInput = {
  /** One method for the whole bill... */
  method?: PayMethod;
  /** satang taken off the subtotal */
  discount?: number;
  /** satang handed over; only meaningful for CASH */
  received?: number;
  /** ...or several: the amounts must add up to the bill exactly. */
  payments?: PayPart[];
  /** Who is taking the money (for the audit trail of discounts). */
  by?: Actor | null;
  /** When the money was taken, if not now (an offline sale sent later). */
  paidAt?: Date;
  /** The bill total (satang) the cashier saw. If the bill changed since (items added, prices moved), nothing is closed (PRICE_CHANGED). Optional so an older open page still pays. */
  expectedTotal?: number;
};

/**
 * Close the bill. The totals are computed here, from the database - never
 * trusted from the browser - and frozen onto the order.
 * Paying an already-paid order is a harmless no-op (double tap, retry).
 */
export type PayResult = { orderId: string; alreadyPaid: boolean; total: number; change: number };

const MAX_PARTS = 3;

/** Turn what the cashier entered into the rows to store, checking every rule here rather than trusting the screen. */
function resolveParts(input: PayInput, total: number): { method: PayMethod; amount: number; received: number }[] {
  const raw: PayPart[] = input.payments?.length ? input.payments : [{ method: input.method ?? "CASH", amount: total, received: input.received }];
  if (raw.length > MAX_PARTS) throw new DomainError("INVALID", "แบ่งจ่ายได้ไม่เกิน 3 วิธี");
  if (new Set(raw.map((p) => p.method)).size !== raw.length) throw new DomainError("INVALID", "วิธีจ่ายซ้ำกัน รวมเป็นก้อนเดียว");
  const parts = raw.map((p) => {
    if (!Number.isInteger(p.amount) || p.amount < 0 || (raw.length > 1 && p.amount === 0)) throw new DomainError("BAD_AMOUNT", "จำนวนเงินไม่ถูกต้อง");
    let received = p.amount;
    if (p.method === "CASH") {
      received = p.received ?? p.amount;
      if (!Number.isInteger(received) || received < 0) throw new DomainError("BAD_AMOUNT", "จำนวนเงินไม่ถูกต้อง");
      if (received > MAX_CASH_RECEIVED) throw new DomainError("BAD_AMOUNT", "เงินที่รับมากเกินไป (สูงสุด ฿100,000) ตรวจจำนวนเงินอีกครั้ง");
      if (received < p.amount) throw new DomainError("UNDERPAID", "รับเงินไม่ครบ");
    }
    return { method: p.method, amount: p.amount, received };
  });
  if (parts.reduce((s, p) => s + p.amount, 0) !== total) throw new DomainError("INVALID", "ยอดที่แบ่งจ่ายไม่ตรงกับยอดบิล");
  return parts;
}

export async function payInTx(tx: Tx, orderId: string, input: PayInput): Promise<PayResult> {
  // A table bill: the table's lock first (same order as placing / moving), then the bill row. Bills without a table (booth, takeaway) skip it.
  const pre = await tx.order.findUnique({ where: { id: orderId }, select: { tableId: true } });
  if (pre?.tableId) await lockTables(tx, [pre.tableId]);
  const rows = await tx.$queryRaw<{ status: string; total: number | null; change: number | null }[]>`SELECT status::text AS status, "total", "change" FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
  const status = rows[0]?.status;
  if (!status) throw new DomainError("ORDER_NOT_FOUND", "ไม่พบบิลนี้");
  if (status === "PAID") return { orderId, alreadyPaid: true, total: rows[0].total ?? 0, change: rows[0].change ?? 0 };
  if (status !== "OPEN") throw new DomainError("ORDER_CLOSED", "บิลนี้ถูกยกเลิกแล้ว");
  if (pre?.tableId && (await tx.order.findUnique({ where: { id: orderId }, select: { tableId: true } }))?.tableId !== pre.tableId) throw new DomainError("INVALID", "บิลนี้ถูกย้ายโต๊ะ ลองอีกครั้ง");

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

  if (input.expectedTotal !== undefined && input.expectedTotal !== t.total) {
    throw new DomainError("PRICE_CHANGED", `ยอดบิลเปลี่ยนไปแล้ว ยอดใหม่ ฿${(t.total / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })} ตรวจยอดแล้วกดยืนยันอีกครั้ง`);
  }

  const parts = resolveParts(input, t.total);
  const received = parts.reduce((s, p) => s + p.received, 0);
  const main = parts.reduce((a, b) => (b.amount > a.amount ? b : a));

  await tx.order.update({
    where: { id: orderId },
    data: {
      status: "PAID",
      paidAt: input.paidAt ?? new Date(),
      payMethod: main.method,
      subtotal: t.subtotal,
      discount: t.discount,
      serviceBp: shop.serviceBp,
      serviceAmount: t.serviceAmount,
      total: t.total,
      received,
      change: received - t.total,
    },
  });
  await tx.payment.createMany({ data: parts.map((p) => ({ orderId, method: p.method, amount: p.amount, received: p.received })) });
  if (pre?.tableId) await closeSessionsTx(tx, pre.tableId, "PAID"); // paid in full: this QR is dead
  if (t.discount > 0) await writeAudit(tx, { action: "DISCOUNT", orderId, by: input.by, amount: t.discount });
  return { orderId, alreadyPaid: false, total: t.total, change: received - t.total };
}

export async function payOrder(orderId: string, input: PayInput): Promise<PayResult> {
  return prisma.$transaction((tx) => payInTx(tx, orderId, input));
}


export type BoothSaleInput = {
  boothId: string;
  lines: Line[];
  method?: PayMethod;
  discount?: number;
  received?: number;
  /** Paid with more than one method: amounts add up to the bill. */
  payments?: PayPart[];
  /** One press of "รับเงิน". A retry with the same id returns the same sale. */
  submissionId: string;
  soldBy?: { id: string; name: string } | null;
  /** Who to name in the audit trail (a discount); falls back to soldBy. */
  by?: Actor | null;
  /** Set when the sale was made offline and is only now arriving. `expectedTotal` is what the device charged (satang). */
  /** the sale was handed in from a sign-in that a newer login elsewhere had replaced */
  fromReplacedLogin?: boolean;
  /** Online sale only: the bill total (satang) the cashier saw. If the prices moved since, the whole sale is refused (PRICE_CHANGED): no bill, no stock taken. Optional so an older open page still sells. */
  expectedTotal?: number;
  offline?: { at: number; expectedTotal: number; /** the number on the customer's slip */ ticket?: string; /** book it at the prices charged even though the menu changed */ accept?: boolean };
};
export type BoothSaleResult = PayResult & { queueNo: number; queueLabel: string; duplicate: boolean; /** something the cashier should know about this sale (offline) */ notice?: string };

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

/** Read only: did the sale with this submission id reach the system? (a lost answer: the cashier may not know) */
export async function boothSaleStatus(boothId: string, submissionId: string): Promise<(BoothSaleResult & { pays: { method: string; amount: number }[] }) | null> {
  const hit = await prisma.orderItem.findFirst({
    where: { submissionKey: { startsWith: submissionId + ":" }, order: { boothId } },
    select: { orderId: true },
  });
  if (!hit) return null;
  const sale = await saleOf(hit.orderId, true);
  const pays = await prisma.payment.findMany({ where: { orderId: hit.orderId }, select: { method: true, amount: true } });
  return { ...sale, pays: pays.map((p) => ({ method: String(p.method), amount: p.amount })) };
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
  if (again) {
    const notice = input.offline ? await offlineNoticeFor(again.orderId) : undefined;
    return notice ? { ...again, notice } : again;
  }

  try {
    let notice: string | undefined;
    const orderId = await prisma.$transaction(async (tx) => {
      const at = input.offline ? soldAt(input.offline.at) : undefined;
      const shortfalls: { name: string; qty: number }[] = [];
      const id = await placeInTx(
        tx,
        { boothId: input.boothId, type: "TAKEAWAY", lines, source: "STAFF", submissionId: input.submissionId, itemStatus: "SERVED", soldBy: input.soldBy, lenient: !!input.offline, at, chargedPrices: !!input.offline?.accept, shortfalls },
        lines,
      );
      if (input.expectedTotal !== undefined && !input.offline) {
        // The same sum the payment is about to make, inside this transaction: if it differs from what the screen showed, nothing is booked.
        const placed = await tx.orderItem.findMany({ where: { orderId: id, status: { not: "CANCELLED" } }, select: { price: true, qty: true } });
        const now = calcTotals({ lines: placed, discount: input.discount, serviceBp: (await getShop(tx)).serviceBp }).total;
        if (now !== input.expectedTotal) throw new DomainError("PRICE_CHANGED", `ราคาเพิ่งเปลี่ยน ยอดใหม่ ฿${(now / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })} ปิดหน้านี้แล้วเปิดหน้ารับเงินใหม่`);
      }
      let paid;
      try {
        paid = await payInTx(tx, id, { method: input.method, discount: input.discount, received: input.received, payments: input.payments, by: input.by ?? input.soldBy ?? null, paidAt: at });
      } catch (e) {
        // The device's own amounts were right for the prices it had. If they no longer fit, the menu price changed: say so instead of "underpaid".
        if (input.offline && !input.offline.accept && isDomainError(e) && (e.code === "UNDERPAID" || e.code === "INVALID")) throw new DomainError("PRICE_CHANGED", "ราคาเมนูเปลี่ยนระหว่างที่ออฟไลน์ ยอดไม่ตรงกับที่เก็บจากลูกค้า ตรวจรายการนี้");
        throw e;
      }
      if (input.offline) {
        const off = input.offline;
        const actor = input.by ?? input.soldBy ?? null;
        if (paid.total !== off.expectedTotal) {
          // The device charged the customer at the prices it had. If the menu changed since, do not quietly book a different amount:
          // staff must look at it (and may then accept the amount actually charged, which is logged).
          if (!off.accept) throw new DomainError("PRICE_CHANGED", "ราคาเมนูเปลี่ยนระหว่างที่ออฟไลน์ ยอดไม่ตรงกับที่เก็บจากลูกค้า ตรวจรายการนี้");
          await writeAudit(tx, { action: "OFFLINE_REPRICED", orderId: id, by: actor, amount: paid.total, reason: `ขายออฟไลน์ตามราคาที่เก็บจริง (ราคาเมนูตอนนี้ต่างไป ยอดควรเป็น ฿${(off.expectedTotal / 100).toLocaleString("en-US")})` });
        } else if (off.accept) {
          await writeAudit(tx, { action: "OFFLINE_REPRICED", orderId: id, by: actor, amount: paid.total, reason: "บันทึกบิลออฟไลน์ตามที่เก็บจริง" });
        }
        if (input.fromReplacedLogin) {
          await writeAudit(tx, { action: "OFFLINE_OTHER_DEVICE", orderId: id, by: actor, amount: paid.total, reason: "ขายตอนออฟไลน์ แล้วส่งหลังมีการล็อกอินชื่อเดียวกันที่เครื่องอื่น (บิลไม่หาย)" });
        }
        for (const sh of shortfalls) {
          await writeAudit(tx, { action: "OFFLINE_OVERSELL", orderId: id, by: actor, label: sh.name, amount: null, reason: `ขายออฟไลน์เกินสต็อก ${sh.qty} ชิ้น (สต็อกในระบบไม่พอ ตรวจนับของจริง)` });
        }
        if (shortfalls.length) notice = `ขายเกินสต็อก: ${shortfalls.map((x) => `${x.name} ${x.qty} ชิ้น`).join(", ")} ตรวจนับของ`;
        if (off.ticket && (await noteOfflineTicket(tx, id, off.ticket, at ?? new Date(), actor))) {
          notice = `เลขใบ ${off.ticket} ซ้ำกับอีกบิล: มีเครื่องตั้งเลขเครื่องซ้ำกันหรือไม่?` + (notice ? ` · ${notice}` : "");
        }
      }
      return id;
    });
    const sale = await saleOf(orderId, false);
    return notice ? { ...sale, notice } : sale;
  } catch (e) {
    if (isUniqueViolation(e)) {
      const hit = await prior();
      if (hit) {
        const notice = input.offline ? await offlineNoticeFor(hit.orderId) : undefined;
        return notice ? { ...hit, notice } : hit;
      }
    }
    throw e;
  }
}

export type RefundInput = { orderId: string; reason: string; by?: Actor | null };

/**
 * Take back a paid RESTAURANT bill (wrong bill, customer sent it back): the bill is marked cancelled so it drops
 * out of every total. Tracked stock comes back only for dishes that were never carried out; served ones are gone.
 * Whole bills only. Who did it and why goes to the audit log in the same transaction.
 */
export async function refundShopOrder(input: RefundInput): Promise<boolean> {
  const reason = input.reason.trim().slice(0, 100);
  if (!reason) throw new DomainError("INVALID", "ใส่เหตุผลที่คืนเงิน");
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ status: string; boothId: string | null }[]>`SELECT status::text AS status, "boothId" FROM "Order" WHERE id = ${input.orderId} FOR UPDATE`;
    if (rows[0]?.status !== "PAID" || rows[0].boothId) return false;
    const unserved = await tx.orderItem.findMany({
      where: { orderId: input.orderId, status: { in: UNSERVED } },
      select: { menuItemId: true, qty: true },
    });
    for (const it of unserved) await restore(tx, it.menuItemId, it.qty, input.orderId);
    await tx.orderItem.updateMany({ where: { orderId: input.orderId, status: { in: UNSERVED } }, data: { status: "CANCELLED" } });
    const o = await tx.order.update({ where: { id: input.orderId }, data: { status: "CANCELLED" }, select: { total: true, note: true } });
    await tx.order.update({ where: { id: input.orderId }, data: { note: [o.note, "คืนเงินหลังรับเงิน"].filter(Boolean).join(" · ").slice(0, 200) } });
    await writeAudit(tx, { action: "REFUND", orderId: input.orderId, by: input.by, amount: o.total ?? 0, reason });
    return true;
  });
}

export type VoidInput = { orderId: string; reason?: string | null; by?: Actor | null };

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
