import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "./db";
import { resolveWebhook } from "./discordBot";
import { imageKind, sendDiscordFile, slipCaption } from "@/lib/discord";

/**
 * A photo of a transfer slip goes to the Discord slip room, with the bill's number, the transferred amount and who sold it - all read
 * from the database, nothing from the screen. The photo is passed on and never stored (no database, no disk).
 */
export const SLIP_MAX_BYTES = 4_000_000; // Vercel accepts about 4.5 MB per request

/** A bill is named by its id, or (a booth sale that was saved offline) by the submission id the phone made for it. Never by a queue number: those repeat. */
export type SlipRef = { orderId?: string; boothId?: string; submissionId?: string };
export type SlipError = "bad_request" | "not_found" | "not_transfer" | "too_big" | "not_image" | "not_set" | "discord" | "room_gone" | "unsure" | "busy";
export type SlipResult = { ok: true; duplicate?: boolean } | { ok: false; status: number; error: SlipError };

const recent = new Map<string, number>();
const DUP_MS = 10 * 60_000;

let readyAt = 0, readyValue = false;
/** Is the slip room reachable? Cached for a minute and never waits more than 4 s, so a slow Discord cannot slow a page. */
export async function slipReady(): Promise<boolean> {
  if (Date.now() - readyAt < 60_000) return readyValue;
  const v = await Promise.race([resolveWebhook("SLIP").then((u) => !!u).catch(() => false), new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
  if (v === null) return readyValue; // no answer: keep what we knew, try again next time
  readyAt = Date.now(); readyValue = v;
  return v;
}

/** For tests: forget what slipReady() remembered. */
export function forgetSlipReady() { readyAt = 0; }

const sel = { id: true, no: true, total: true, queueNo: true, status: true, boothId: true, soldById: true, soldByName: true, table: { select: { name: true } }, booth: { select: { name: true, prefix: true } }, payments: { select: { method: true, amount: true } } } as const;

/** Has this offline sale reached the server yet? The phone asks this before uploading a photo, so a photo is not sent again and again while the bill is still on the phone. */
export async function slipBillKnown(boothId: string, submissionId: string): Promise<boolean> {
  if (!boothId || !submissionId || submissionId.length > 80) return false;
  return !!(await prisma.orderItem.findFirst({ where: { submissionKey: { startsWith: `${submissionId}:` }, order: { boothId } }, select: { id: true } }));
}

export async function sendSlip(side: "SHOP" | "EVENT", ref: SlipRef, bytes: Uint8Array, sender?: { id: string; name: string } | null): Promise<SlipResult> {
  if (bytes.length === 0) return { ok: false, status: 400, error: "bad_request" };
  if (bytes.length > SLIP_MAX_BYTES) return { ok: false, status: 413, error: "too_big" };
  const kind = imageKind(bytes);
  if (!kind) return { ok: false, status: 415, error: "not_image" };

  let orderId = ref.orderId;
  if (!orderId && ref.submissionId && ref.boothId && ref.submissionId.length <= 80) {
    const hit = await prisma.orderItem.findFirst({ where: { submissionKey: { startsWith: `${ref.submissionId}:` }, order: { boothId: ref.boothId } }, select: { orderId: true } });
    orderId = hit?.orderId;
    if (!orderId) return { ok: false, status: 404, error: "not_found" }; // not synced yet: the phone waits and asks again
  }
  if (!orderId) return { ok: false, status: 400, error: "bad_request" };
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: sel });
  if (!order) return { ok: false, status: 404, error: "not_found" };
  // Each side only handles its own bills.
  if ((side === "EVENT") !== !!order.boothId) return { ok: false, status: 404, error: "not_found" };
  const transfer = order.payments.filter((p) => p.method === "PROMPTPAY").reduce((n, p) => n + p.amount, 0);
  if (order.status !== "PAID" || transfer <= 0) return { ok: false, status: 422, error: "not_transfer" };

  const key = createHash("sha256").update(order.id).update(bytes).digest("hex");
  const now = Date.now();
  for (const [k, at] of recent) if (now - at > DUP_MS) recent.delete(k);
  if (recent.has(key)) return { ok: true, duplicate: true }; // the same photo for the same bill again: not posted twice

  const url = await resolveWebhook("SLIP");
  if (!url) return { ok: false, status: 503, error: "not_set" };
  const booth = !!order.boothId;
  const label = booth ? `${order.booth?.prefix ?? ""}${order.queueNo ?? ""}` : `#${order.no}`;
  const boothName = order.booth?.name ?? "";
  const where = booth ? (boothName.startsWith("บูธ") ? boothName : `บูธ ${boothName}`.trim()) : `ร้าน${order.table?.name ? ` ${order.table.name}` : ""}`;
  const mixed = order.payments.some((p) => p.method !== "PROMPTPAY");
  // a restaurant bill does not record who closed it: the person sending the slip stands in
  const seller = { id: order.soldById ?? sender?.id ?? null, name: order.soldByName ?? sender?.name ?? null };
  const staff = seller.id ? await prisma.staff.findUnique({ where: { id: seller.id }, select: { deviceNo: true } }) : null;
  const caption = slipCaption({ label, where, transfer, total: order.total ?? undefined, by: seller.name, method: mixed ? "พร้อมเพย์ + เงินสด" : "พร้อมเพย์", device: staff?.deviceNo ?? undefined });
  const sent = await sendDiscordFile(url, caption, { bytes, name: `slip-${label.replace(/[^\w-]/g, "") || "bill"}.${kind.ext}`, mime: kind.mime });
  if (sent === "timeout") return { ok: false, status: 504, error: "unsure" }; // it may have arrived: the person checks the room, then decides
  if (sent === "limited") return { ok: false, status: 429, error: "busy" };
  if (sent === "gone") { forgetSlipReady(); return { ok: false, status: 410, error: "room_gone" }; }
  if (sent === "failed") return { ok: false, status: 502, error: "discord" };
  recent.set(key, now);
  return { ok: true };
}
