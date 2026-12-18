"use server";

import { z } from "zod";
import { explain, isDomainError } from "@/server/errors";
import { cancelItem, cancelOrder, payOrder, placeOrder, stepItem } from "@/server/orders";
import { denyKitchen, requireRole } from "@/server/session";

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
    return { orderId: r.orderId };
  });
}

const status = z.enum(["PENDING", "PREPARING", "READY", "SERVED"]);

/** `changed:false` means someone else already moved it - the screen just refreshes. */
export async function stepItemAction(itemId: string, from: string, dir: "forward" | "back" = "forward"): Promise<Result<{ changed: boolean }>> {
  await requireRole("STAFF", "SHOP");
  const s = status.safeParse(from);
  if (!s.success || typeof itemId !== "string") return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  return guarded(async () => ({ changed: await stepItem(itemId, s.data, dir === "back" ? "back" : "forward") }));
}

export async function cancelItemAction(itemId: string): Promise<Result<{ changed: boolean }>> {
  await requireRole("STAFF", "SHOP");
  await denyKitchen();
  return guarded(async () => ({ changed: await cancelItem(String(itemId)) }));
}

export async function cancelOrderAction(orderId: string): Promise<Result<{ changed: boolean }>> {
  await requireRole("STAFF", "SHOP");
  await denyKitchen();
  return guarded(async () => ({ changed: await cancelOrder(String(orderId)) }));
}

const payInput = z.object({
  orderId: z.string().min(1).max(40),
  method: z.enum(["CASH", "PROMPTPAY"]),
  discount: z.number().int().min(0).max(100_000_000).optional(),
  received: z.number().int().min(0).max(1_000_000_000).optional(),
});

export async function payOrderAction(input: unknown): Promise<Result<{ orderId: string; total: number; change: number }>> {
  await requireRole("STAFF", "SHOP");
  await denyKitchen();
  const p = payInput.safeParse(input);
  if (!p.success) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  return guarded(async () => {
    const { orderId, ...rest } = p.data;
    const r = await payOrder(orderId, rest);
    return { orderId: r.orderId, total: r.total, change: r.change };
  });
}
