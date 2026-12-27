"use server";

import { z } from "zod";
import { DomainError, explain, isDomainError } from "@/server/errors";
import { saveShopClose } from "@/server/closing";
import { cancelItem, cancelOrder, payOrder, placeOrder, refundShopOrder, stepItem } from "@/server/orders";
import { notifyClosed, notifyOrdered, notifyPaid, notifyReady, notifyVoided } from "@/server/notify";
import { baseUrl } from "@/server/baseUrl";
import { denyKitchen, requireRole } from "@/server/session";
import { askPrint, closeEmptyTable, openTable, rotateSession, tokenOf } from "@/server/tableSession";
import { auditActor, whoForAction } from "@/server/who";

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function guarded<T extends object>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, ...(await fn()) };
  } catch (e) {
    if (!isDomainError(e)) console.error("staff action failed", e);
    return { ok: false, error: explain(e) };
  }
}

const line = z.object({
  menuItemId: z.string().min(1).max(40),
  qty: z.number().int().min(1).max(99),
  note: z.string().max(120).nullish(),
});
const addInput = z.object({
  orderId: z.string().max(40).optional(),
  tableId: z.string().max(40).optional(),
  type: z.enum(["TAKEAWAY", "DINE_IN"]).optional(),
  note: z.string().max(200).nullish(),
  submissionId: z.string().min(8).max(64),
  lines: z.array(line).min(1).max(40),
});

export async function addItemsAction(input: unknown): Promise<Result<{ orderId: string }>> {
  await requireRole("STAFF", "SHOP");
  await denyKitchen();
  const p = addInput.safeParse(input);
  if (!p.success) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  return guarded(async () => {
    const r = await placeOrder({ ...p.data, source: "STAFF" });
    notifyOrdered(r.orderId, p.data.submissionId, r.duplicate);
    return { orderId: r.orderId };
  });
}

const link = async (token: string) => `${await baseUrl()}/t/${token}`;

/** Open a table: a new QR for this sitting. `print` asks the counter screen for a slip. A table another phone opened first just returns its QR. */
export async function openTableAction(tableId: string, print: boolean): Promise<Result<{ sessionId: string; url: string }>> {
  await requireRole("STAFF", "SHOP");
  await denyKitchen();
  if (typeof tableId !== "string" || !tableId) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  return guarded(async () => {
    const r = await openTable(tableId, { print: !!print, by: (await auditActor())?.name });
    return { sessionId: r.sessionId, url: await link(r.token) };
  });
}

/** The QR of an open table, for the staff screen (the board data never carries tokens). */
export async function tableQrAction(sessionId: string): Promise<Result<{ url: string }>> {
  await requireRole("STAFF", "SHOP");
  await denyKitchen();
  return guarded(async () => {
    const t = await tokenOf(String(sessionId));
    if (!t) throw new DomainError("SESSION_CLOSED", "โต๊ะนี้ปิดไปแล้ว");
    return { url: await link(t) };
  });
}

export async function reprintQrAction(sessionId: string): Promise<Result<{ changed: boolean }>> {
  await requireRole("STAFF", "SHOP");
  await denyKitchen();
  return guarded(async () => ({ changed: await askPrint(String(sessionId)) }));
}

/** A new QR for the same sitting: the old slip stops working, the bill stays. */
export async function rotateQrAction(sessionId: string): Promise<Result<{ sessionId: string; url: string }>> {
  await requireRole("STAFF", "SHOP");
  await denyKitchen();
  return guarded(async () => {
    const r = await rotateSession(String(sessionId), (await auditActor())?.name);
    return { sessionId: r.sessionId, url: await link(r.token) };
  });
}

/** Close a table nobody ordered at (opened by mistake). A table with dishes on its bill is refused. */
export async function closeEmptyTableAction(tableId: string): Promise<Result<{ changed: boolean }>> {
  await requireRole("STAFF", "SHOP");
  await denyKitchen();
  return guarded(async () => ({ changed: await closeEmptyTable(String(tableId)) }));
}

const status = z.enum(["PENDING", "PREPARING", "READY", "SERVED"]);

/** `changed:false` means someone else already moved it - the screen just refreshes. */
export async function stepItemAction(itemId: string, from: string, dir: "forward" | "back" = "forward"): Promise<Result<{ changed: boolean }>> {
  await requireRole("STAFF", "SHOP");
  const s = status.safeParse(from);
  if (!s.success || typeof itemId !== "string") return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  return guarded(async () => {
    const changed = await stepItem(itemId, s.data, dir === "back" ? "back" : "forward");
    if (changed && dir !== "back" && s.data === "PREPARING") notifyReady(itemId); // the dish just became READY
    return { changed };
  });
}

export async function cancelItemAction(itemId: string): Promise<Result<{ changed: boolean }>> {
  await requireRole("STAFF", "SHOP");
  await denyKitchen();
  return guarded(async () => ({ changed: await cancelItem(String(itemId), await auditActor()) }));
}

export async function cancelOrderAction(orderId: string): Promise<Result<{ changed: boolean }>> {
  await requireRole("STAFF", "SHOP");
  await denyKitchen();
  return guarded(async () => ({ changed: await cancelOrder(String(orderId), await auditActor()) }));
}

const payInput = z.object({
  orderId: z.string().min(1).max(40),
  method: z.enum(["CASH", "PROMPTPAY"]).optional(),
  discount: z.number().int().min(0).max(100_000_000).optional(),
  /** the total the screen showed: if the bill changed meanwhile nothing is closed */
  expectedTotal: z.number().int().min(0).max(1_000_000_000).optional(),
  received: z.number().int().min(0).max(1_000_000_000).optional(),
  /** paid with more than one method: the amounts add up to the bill */
  payments: z.array(z.object({
    method: z.enum(["CASH", "PROMPTPAY"]),
    amount: z.number().int().min(0).max(1_000_000_000),
    received: z.number().int().min(0).max(1_000_000_000).optional(),
  })).min(1).max(3).optional(),
}).refine((v) => v.method || v.payments, "method");

export async function payOrderAction(input: unknown): Promise<Result<{ orderId: string; total: number; change: number; alreadyPaid: boolean }>> {
  await requireRole("STAFF", "SHOP");
  await denyKitchen();
  const p = payInput.safeParse(input);
  if (!p.success) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  return guarded(async () => {
    const { orderId, ...rest } = p.data;
    const r = await payOrder(orderId, { ...rest, by: await auditActor() });
    notifyPaid(r.orderId, { duplicate: r.alreadyPaid });
    return { orderId: r.orderId, total: r.total, change: r.change, alreadyPaid: r.alreadyPaid };
  });
}

/** Take back a paid restaurant bill. A reason is required; who did it is recorded. */
export async function refundShopAction(orderId: string, reason?: string): Promise<Result<{ changed: boolean }>> {
  await requireRole("STAFF", "SHOP");
  await denyKitchen();
  const why = typeof reason === "string" ? reason.trim().slice(0, 100) : "";
  if (!why) return { ok: false, error: "เลือกเหตุผลที่คืนเงิน" };
  return guarded(async () => {
    const changed = await refundShopOrder({ orderId: String(orderId), reason: why, by: await auditActor() });
    if (changed) notifyVoided(String(orderId), why, true, (await auditActor())?.name);
    return { changed };
  });
}

const close = z.object({
  float: z.number().int().min(0).max(1_000_000_000),
  counted: z.number().int().min(0).max(1_000_000_000),
  note: z.string().max(200).optional(),
});

/** Save the closing cash count of the restaurant drawer. */
export async function saveShopCloseAction(input: unknown): Promise<Result<{ diff: number; expected: number }>> {
  await requireRole("STAFF", "SHOP");
  await denyKitchen();
  const p = close.safeParse(input);
  if (!p.success) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  return guarded(async () => {
    const who = await whoForAction();
    const r = await saveShopClose({ ...p.data, staffName: who?.name });
    notifyClosed({ boothId: null }, { counted: r.counted, expected: r.expected, diff: r.diff });
    return { diff: r.diff, expected: r.expected };
  });
}
