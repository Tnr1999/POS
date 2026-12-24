import "server-only";
import { after } from "next/server";
import { prisma } from "./db";
import { addDays, dayStart, todayInShop } from "./reports";
import { closeMessage, paidMessage, sendDiscord, voidMessage } from "@/lib/discord";

/**
 * Tell the owners in Discord. Always AFTER the response, so a sale is never slower, and never throws: if Discord is down
 * or a link is not set, nothing happens. Links are set in the server environment (never in code or logs):
 *   DISCORD_WEBHOOK_BOOTH   paid / cancelled booth bills
 *   DISCORD_WEBHOOK_SHOP    paid / refunded restaurant bills
 *   DISCORD_WEBHOOK_SUMMARY closing summaries (booth and restaurant)
 */
const hook = (k: "BOOTH" | "SHOP" | "SUMMARY") => process.env[`DISCORD_WEBHOOK_${k}`] || undefined;

function later(job: () => Promise<void>) {
  try {
    after(async () => { try { await job(); } catch { /* a notice must never matter */ } });
  } catch { /* outside a request: nothing to do */ }
}

async function orderInfo(orderId: string) {
  const o = await prisma.order.findUnique({
    where: { id: orderId },
    select: { no: true, queueNo: true, total: true, discount: true, boothId: true, table: { select: { name: true } }, booth: { select: { name: true, prefix: true } }, payments: { select: { method: true, amount: true } } },
  });
  if (!o) return null;
  const booth = !!o.boothId;
  return {
    booth, total: o.total ?? 0, discount: o.discount,
    label: booth ? `${o.booth?.prefix ?? ""}${o.queueNo ?? ""}` : `#${o.no}`,
    where: booth ? (o.booth?.name ?? "บูธ") : `ร้าน${o.table?.name ? ` ${o.table.name}` : ""}`,
    pays: o.payments.map((p) => ({ method: p.method as string, amount: p.amount })),
  };
}

/** A bill was paid (a retry that found the bill already booked is not announced again). */
export function notifyPaid(orderId: string, opts: { duplicate?: boolean; offline?: boolean } = {}) {
  if (opts.duplicate) return;
  later(async () => {
    const o = await orderInfo(orderId);
    if (!o) return;
    await sendDiscord(hook(o.booth ? "BOOTH" : "SHOP"), paidMessage({ ...o, offline: opts.offline }));
  });
}

/** A paid bill was cancelled (booth) or refunded (restaurant). Only call when something really changed. */
export function notifyVoided(orderId: string, reason: string, refund = false) {
  later(async () => {
    const o = await orderInfo(orderId);
    if (!o) return;
    await sendDiscord(hook(o.booth ? "BOOTH" : "SHOP"), voidMessage({ ...o, reason, refund }));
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
    await sendDiscord(hook("SUMMARY"), closeMessage({ where: scope.boothId ? (booth?.name ?? "บูธ") : "ร้าน", day, bills, cash: sum("CASH"), transfer: sum("PROMPTPAY"), ...c }));
  });
}
