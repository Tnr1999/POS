"use server";

import { z } from "zod";
import { explain, isDomainError } from "@/server/errors";
import { saveBoothClose } from "@/server/closing";
import { boothSale, voidBoothOrder } from "@/server/orders";
import { requireRole } from "@/server/session";
import { verifyStaffPin } from "@/server/staff";
import { forgetWho, rememberWho, whoForAction } from "@/server/who";

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const sale = z.object({
  boothId: z.string().min(1).max(40),
  submissionId: z.string().min(8).max(64),
  method: z.enum(["CASH", "PROMPTPAY"]),
  received: z.number().int().min(0).max(1_000_000_000).optional(),
  discount: z.number().int().min(0).max(1_000_000_000).optional(),
  lines: z.array(z.object({
    menuItemId: z.string().min(1).max(40),
    qty: z.number().int().min(1).max(99),
    picks: z.array(z.object({ group: z.string().max(40), choice: z.string().max(40) })).max(20).optional(),
  })).min(1).max(40),
});

export async function boothSaleAction(input: unknown): Promise<Result<{ orderId: string; queueLabel: string; total: number; change: number; duplicate: boolean }>> {
  await requireRole("STAFF");
  const p = sale.safeParse(input);
  if (!p.success) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  try {
    const who = await whoForAction();
    const r = await boothSale({ ...p.data, soldBy: who });
    return { ok: true, orderId: r.orderId, queueLabel: r.queueLabel, total: r.total, change: r.change, duplicate: r.duplicate };
  } catch (e) {
    if (!isDomainError(e)) console.error("booth sale failed", e);
    return { ok: false, error: explain(e) };
  }
}

export async function voidBoothAction(orderId: string, reason?: string): Promise<Result<{ changed: boolean }>> {
  await requireRole("STAFF");
  try {
    const why = typeof reason === "string" ? reason.trim().slice(0, 100) : "";
    if (!why) return { ok: false, error: "เลือกเหตุผลที่ยกเลิกบิล" };
    const who = await whoForAction();
    return { ok: true, changed: await voidBoothOrder({ orderId: String(orderId), reason: why, by: who }) };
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
  await requireRole("STAFF");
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

/** Sign in at the till with a name and PIN. Needs the shop login first. */
export async function signInStaffAction(staffId: string, pin: string): Promise<Result<{ name: string }>> {
  await requireRole("STAFF");
  try {
    const who = await verifyStaffPin(String(staffId), String(pin).slice(0, 12));
    await rememberWho(who);
    return { ok: true, name: who.name };
  } catch (e) {
    if (!isDomainError(e)) console.error("staff sign-in failed", e);
    return { ok: false, error: explain(e) };
  }
}

export async function signOutStaffAction(): Promise<Result> {
  await requireRole("STAFF");
  await forgetWho();
  return { ok: true };
}
