import "server-only";
import { after } from "next/server";
import { prisma } from "./db";
import { addDays, dayStart, todayInShop } from "./reports";
import { createBatcher, crossingsFromMovements, orderContent, orderEmbed, cashOffMessage, closeMessage, lowStockMessage, paidParts, sendDiscord, voidMessage } from "@/lib/discord";
import { resolveWebhook } from "./discordBot";
import { sendServedPush, sendStationPush } from "./push";
import { LOW_STOCK } from "@/lib/stock";

/**
 * Tell the owners in Discord. Always AFTER the response, so a sale is never slower, and never throws: if Discord is down
 * or a link is not set, nothing happens. Links are set in the server environment (never in code or logs):
 *   DISCORD_WEBHOOK_BOOTH   paid / cancelled booth bills
 *   DISCORD_WEBHOOK_SHOP    paid / refunded restaurant bills
 *   DISCORD_WEBHOOK_SUMMARY closing summaries (booth and restaurant)
 *   DISCORD_WEBHOOK_KITCHEN / DISCORD_WEBHOOK_BAR  a new restaurant order for the kitchen / the bar ("Kitchen order" / "Bar order" lead the text so a voice bot reads it)
 *   DISCORD_WEBHOOK_ALERT   urgent only: cancelled/refunded bills (with who), cash that does not match, drinks running low or out
 *                           (if not set, cancellations still go to the sales room as before)
 */
/** A link in the environment wins; otherwise the bot finds the room's own link (after "ตั้งห้อง Discord" in settings). */
const batched = createBatcher((url, text) => sendDiscord(url, text));
/** Rooms that carry many short lines (bills, summaries, alerts) merge lines that come close together into one message. */
async function room(k: "BOOTH" | "SHOP" | "SUMMARY" | "ALERT", text: string | string[], fallback?: "BOOTH" | "SHOP") {
  const url = (await hook(k)) ?? (fallback ? await hook(fallback) : undefined);
  if (url) await Promise.all((Array.isArray(text) ? text : [text]).map((t) => batched(url, t)));
}
const hook = (k: "BOOTH" | "SHOP" | "SUMMARY" | "ALERT" | "KITCHEN" | "BAR") => resolveWebhook(k);

function later(job: () => Promise<void>) {
  try {
    after(async () => { try { await job(); } catch { /* a notice must never matter */ } });
  } catch { /* outside a request: nothing to do */ }
}

async function orderInfo(orderId: string) {
  const o = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, no: true, queueNo: true, total: true, discount: true, boothId: true, table: { select: { name: true } }, booth: { select: { name: true, prefix: true } }, payments: { select: { method: true, amount: true } }, items: { where: { status: { not: "CANCELLED" } }, select: { menuItemId: true, name: true, qty: true, note: true } } },
  });
  if (!o) return null;
  const booth = !!o.boothId;
  return {
    booth, total: o.total ?? 0, discount: o.discount,
    label: booth ? `${o.booth?.prefix ?? ""}${o.queueNo ?? ""}` : `#${o.no}`,
    where: booth ? (o.booth?.name ?? "บูธ") : `ร้าน${o.table?.name ? ` ${o.table.name}` : ""}`,
    pays: o.payments.map((p) => ({ method: p.method as string, amount: p.amount })),
    items: o.items,
  };
}

/** A restaurant order was just placed (by staff or by the customer's QR): one message per room for the dishes of THIS submission. Not for a retry that found it already placed. */
export function notifyOrdered(orderId: string, submissionId: string, duplicate: boolean) {
  if (duplicate) return;
  later(async () => {
    const o = await prisma.order.findUnique({ where: { id: orderId }, select: { no: true, type: true, note: true, table: { select: { name: true } } } });
    const items = await prisma.orderItem.findMany({
      where: { orderId, submissionKey: { startsWith: `${submissionId}:` }, status: { not: "CANCELLED" } },
      orderBy: { createdAt: "asc" },
      select: { name: true, qty: true, note: true, createdAt: true, menuItem: { select: { station: true, category: { select: { station: true } } } } },
    });
    if (!o || items.length === 0) return;
    const where = o.table?.name ?? `takeaway ${o.no}`;
    for (const st of ["KITCHEN", "BAR"] as const) {
      const mine = items.filter((i) => (i.menuItem?.station ?? i.menuItem?.category?.station ?? "KITCHEN") === st);
      if (mine.length === 0) continue;
      await Promise.allSettled([
        sendDiscord(await hook(st), orderContent(st, where), { embeds: [orderEmbed(st, mine, o.note)] }),
        sendStationPush(st, where, mine), // phones that turned on notifications on the kitchen screen (needs VAPID_* in the environment)
      ]);
    }
    // Restaurant stock is taken when the order is placed, so that is when "running low" is said (once: from this order's own movements).
    const first = items.reduce((m, i) => (i.createdAt < m ? i.createdAt : m), items[0].createdAt);
    const earlier = await prisma.orderItem.aggregate({ where: { orderId, NOT: { submissionKey: { startsWith: `${submissionId}:` } }, createdAt: { lte: first } }, _max: { createdAt: true } });
    const moves = await prisma.stockMovement.findMany({
      where: { orderId, reason: "SALE", delta: { lt: 0 }, createdAt: { lte: first, ...(earlier._max.createdAt ? { gt: earlier._max.createdAt } : {}) } },
      orderBy: { createdAt: "asc" }, select: { delta: true, balance: true, menuItem: { select: { name: true } } },
    });
    for (const c of crossingsFromMovements(moves.map((m) => ({ name: m.menuItem.name, delta: m.delta, balance: m.balance })), LOW_STOCK)) await room("ALERT", lowStockMessage({ where: "ร้าน", ...c }));
  });
}

/**
 * The kitchen finished a dish: tell the floor staff's phones - once for several dishes of one table pressed close together, and not at all if
 * the kitchen took it back in the meantime. After `waitMs` only the LAST ready dish of the table speaks (a later one makes this one stay quiet).
 */
export function notifyReady(itemId: string, waitMs = 3000) {
  later(() => announceReady(itemId, waitMs));
}
export async function announceReady(itemId: string, waitMs = 3000) {
  await new Promise((r) => setTimeout(r, waitMs));
  const it = await prisma.orderItem.findUnique({ where: { id: itemId }, select: { status: true, updatedAt: true, orderId: true, order: { select: { no: true, table: { select: { name: true } } } } } });
  if (!it || it.status !== "READY") return; // taken back (or already carried out)
  const newer = await prisma.orderItem.count({ where: { orderId: it.orderId, status: "READY", updatedAt: { gt: it.updatedAt } } });
  if (newer > 0) return; // a dish pressed after this one will announce for both
  await sendServedPush(it.order.table?.name ?? `กลับบ้าน #${it.order.no}`, it.orderId);
}

/** A bill was paid (a retry that found the bill already booked is not announced again). */
export function notifyPaid(orderId: string, opts: { duplicate?: boolean; offline?: boolean } = {}) {
  if (opts.duplicate) return;
  later(async () => {
    const o = await orderInfo(orderId);
    if (!o) return;
    await room(o.booth ? "BOOTH" : "SHOP", paidParts({ ...o, offline: opts.offline }));
    // Booth stock is taken when the bill is made: say "running low" from the movements this bill wrote. (The restaurant says it when the order is placed.)
    if (!o.booth) return;
    const moves = await prisma.stockMovement.findMany({ where: { orderId, reason: "SALE", delta: { lt: 0 } }, orderBy: { createdAt: "asc" }, select: { delta: true, balance: true, menuItem: { select: { name: true } } } });
    for (const c of crossingsFromMovements(moves.map((m) => ({ name: m.menuItem.name, delta: m.delta, balance: m.balance })), LOW_STOCK)) await room("ALERT", lowStockMessage({ where: o.where, ...c }));
  });
}

/** A paid bill was cancelled (booth) or refunded (restaurant). Only call when something really changed. */
export function notifyVoided(orderId: string, reason: string, refund = false, by?: string | null) {
  later(async () => {
    const o = await orderInfo(orderId);
    if (!o) return;
    await room("ALERT", voidMessage({ ...o, reason, refund, by }), o.booth ? "BOOTH" : "SHOP");
  });
}

/** The drawer was counted: how many bills, cash, transfers, and how the count compared. */
export function notifyClosed(scope: { boothId: string | null }, c: { counted: number; expected: number; diff: number }) {
  later(async () => {
    const day = todayInShop();
    const range = { gte: dayStart(day), lt: dayStart(addDays(day, 1)) };
    const where = { ...scope, status: "PAID" as const, paidAt: range };
    const [bills, pays, booth] = await Promise.all([
      prisma.order.count({ where }),
      prisma.payment.groupBy({ by: ["method"], where: { order: where }, _sum: { amount: true } }),
      scope.boothId ? prisma.booth.findUnique({ where: { id: scope.boothId }, select: { name: true } }) : null,
    ]);
    const sum = (m: string) => pays.find((p) => p.method === m)?._sum.amount ?? 0;
    const place = scope.boothId ? (booth?.name ?? "บูธ") : "ร้าน";
    await room("SUMMARY", closeMessage({ where: place, day, bills, cash: sum("CASH"), transfer: sum("PROMPTPAY"), ...c }));
    if (c.diff !== 0) await room("ALERT", cashOffMessage({ where: place, day, ...c }));
  });
}
