"use server";

import { z } from "zod";
import { explain, isDomainError } from "@/server/errors";
import { saveBoothClose } from "@/server/closing";
import { boothBillsMore, boothReceipt, type BoothReceipt } from "@/server/booth";
import { boothSale, boothSaleStatus, voidBoothOrder } from "@/server/orders";
import { canWorkIn } from "@/lib/auth";
import { currentSession, replacedSession, requireRole } from "@/server/session";
import { auditActor, whoForAction } from "@/server/who";

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const sale = z.object({
  boothId: z.string().min(1).max(40),
  submissionId: z.string().min(8).max(64),
  method: z.enum(["CASH", "PROMPTPAY"]).optional(),
  payments: z.array(z.object({
    method: z.enum(["CASH", "PROMPTPAY"]),
    amount: z.number().int().min(0).max(1_000_000_000),
    received: z.number().int().min(0).max(1_000_000_000).optional(),
  })).min(1).max(3).optional(),
  received: z.number().int().min(0).max(1_000_000_000).optional(),
  discount: z.number().int().min(0).max(1_000_000_000).optional(),
  /** online: the total the cashier saw; a mismatch refuses the sale (PRICE_CHANGED) */
  expectedTotal: z.number().int().min(0).max(1_000_000_000).optional(),
  lines: z.array(z.object({
    menuItemId: z.string().min(1).max(40),
    qty: z.number().int().min(1).max(99),
    picks: z.array(z.object({ group: z.string().max(40), choice: z.string().max(40) })).max(20).optional(),
    /** offline only: the unit price the device charged */
    unit: z.number().int().min(0).max(100_000_000).optional(),
  })).min(1).max(40),
  /** a sale made offline and sent later */
  offline: z.object({ at: z.number().int(), expectedTotal: z.number().int().min(0).max(1_000_000_000), ticket: z.string().max(12).optional(), accept: z.boolean().optional() }).optional(),
}).refine((v) => v.method || v.payments, "method");

export async function boothSaleAction(input: unknown): Promise<Result<{ orderId: string; queueLabel: string; total: number; change: number; duplicate: boolean; notice?: string }> | { ok: false; error: string; code: string }> {
  const p = sale.safeParse(input);
  // A seller can be signed in on one device at a time. A device that sold offline before it heard about a newer login elsewhere
  // may still hand in THOSE sales (the money was taken): they are booked under the right person and flagged. Nothing else is allowed.
  let late: { id: string; name: string } | null = null;
  if (p.success && p.data.offline && !(await currentSession())) {
    const r = await replacedSession();
    if (r?.staffId && r.name && canWorkIn(r.area, "EVENT")) late = { id: r.staffId, name: r.name };
  }
  if (!late) await requireRole("STAFF", "EVENT");
  if (!p.success) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  try {
    const who = late ?? (await whoForAction());
    const r = await boothSale({ ...p.data, soldBy: who, by: late ?? (await auditActor()), ...(late ? { fromReplacedLogin: true } : {}) });
    return { ok: true, orderId: r.orderId, queueLabel: r.queueLabel, total: r.total, change: r.change, duplicate: r.duplicate, ...(r.notice ? { notice: r.notice } : {}) };
  } catch (e) {
    if (!isDomainError(e)) console.error("booth sale failed", e);
    return { ok: false, error: explain(e), ...(isDomainError(e) ? { code: e.code } : {}) } as { ok: false; error: string; code: string };
  }
}

/** Read only: has the sale with this id been booked? Lets a cashier whose answer was lost find out before dropping or repeating a bill. */
export async function boothSaleStatusAction(boothId: unknown, submissionId: unknown): Promise<Result<{ found: boolean; orderId?: string; queueLabel?: string; total?: number; change?: number; pays?: { method: string; amount: number }[] }>> {
  await requireRole("STAFF", "EVENT");
  if (typeof boothId !== "string" || typeof submissionId !== "string" || submissionId.length < 8 || submissionId.length > 64) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  try {
    const r = await boothSaleStatus(boothId, submissionId);
    return r ? { ok: true, found: true, orderId: r.orderId, queueLabel: r.queueLabel, total: r.total, change: r.change, pays: r.pays } : { ok: true, found: false };
  } catch (e) {
    return { ok: false, error: explain(e) };
  }
}

/** Read only: older bills for the bills list (30 at a time), or one queue number. */
export async function boothBillsMoreAction(boothId: unknown, before: unknown, queue: unknown) {
  await requireRole("STAFF", "EVENT");
  if (typeof boothId !== "string") return [];
  const b = typeof before === "string" && !Number.isNaN(Date.parse(before)) ? new Date(before) : null;
  const q = typeof queue === "number" && Number.isInteger(queue) && queue > 0 ? queue : null;
  return boothBillsMore(boothId, b, q);
}

export async function voidBoothAction(orderId: string, reason?: string): Promise<Result<{ changed: boolean }>> {
  await requireRole("STAFF", "EVENT");
  try {
    const why = typeof reason === "string" ? reason.trim().slice(0, 100) : "";
    if (!why) return { ok: false, error: "เลือกเหตุผลที่ยกเลิกบิล" };
    const who = await whoForAction();
    return { ok: true, changed: await voidBoothOrder({ orderId: String(orderId), reason: why, by: who ?? (await auditActor()) }) };
  } catch (e) {
    if (!isDomainError(e)) console.error("void failed", e);
    return { ok: false, error: explain(e) };
  }
}

const close = z.object({
  boothId: z.string().min(1).max(40),
  float: z.number().int().min(0).max(1_000_000_000),
  counted: z.number().int().min(0).max(1_000_000_000),
  note: z.string().max(200).optional(),
});

/** Save the closing cash count of a booth (staff do this at the booth when they pack up). */
export async function saveCloseAction(input: unknown): Promise<Result<{ diff: number; expected: number }>> {
  await requireRole("STAFF", "EVENT");
  const p = close.safeParse(input);
  if (!p.success) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  try {
    const who = await whoForAction();
    const r = await saveBoothClose({ ...p.data, staffName: who?.name });
    return { ok: true, diff: r.diff, expected: r.expected };
  } catch (e) {
    if (!isDomainError(e)) console.error("booth close failed", e);
    return { ok: false, error: explain(e) };
  }
}

/** Read only: a paid booth bill as saved, to draw it for printing. */
export async function boothReceiptAction(orderId: unknown): Promise<Result<{ receipt: BoothReceipt }>> {
  await requireRole("STAFF", "EVENT");
  if (typeof orderId !== "string" || orderId.length < 8 || orderId.length > 64) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  try {
    const r = await boothReceipt(orderId);
    return r ? { ok: true, receipt: r } : { ok: false, error: "ไม่พบบิลนี้" };
  } catch (e) {
    return { ok: false, error: explain(e) };
  }
}
