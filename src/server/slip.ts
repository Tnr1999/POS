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

export type SlipRef = { orderId?: string; boothId?: string; label?: string };
export type SlipResult = { ok: true; duplicate?: boolean } | { ok: false; status: number; error: "bad_request" | "not_found" | "not_transfer" | "too_big" | "not_image" | "not_set" | "send_failed" };

const recent = new Map<string, number>();
const DUP_MS = 10 * 60_000;

/** Is the slip room reachable (a link in the environment, or found through the bot)? The buttons are hidden when it is not. */
export async function slipReady(): Promise<boolean> {
  try { return !!(await resolveWebhook("SLIP")); } catch { return false; }
}

export async function sendSlip(side: "SHOP" | "EVENT", ref: SlipRef, bytes: Uint8Array): Promise<SlipResult> {
  if (bytes.length === 0) return { ok: false, status: 400, error: "bad_request" };
  if (bytes.length > SLIP_MAX_BYTES) return { ok: false, status: 413, error: "too_big" };
  const kind = imageKind(bytes);
  if (!kind) return { ok: false, status: 415, error: "not_image" };

  let order = ref.orderId
    ? await prisma.order.findUnique({ where: { id: ref.orderId }, select: sel })
    : null;
  if (!order && !ref.orderId && ref.boothId && ref.label) {
    const booth = await prisma.booth.findUnique({ where: { id: ref.boothId }, select: { prefix: true } });
    const m = booth && ref.label.startsWith(booth.prefix ?? "") ? /^(\d{1,6})$/.exec(ref.label.slice((booth.prefix ?? "").length)) : null;
    if (m) order = await prisma.order.findFirst({ where: { boothId: ref.boothId, queueNo: Number(m[1]), status: "PAID" }, orderBy: { createdAt: "desc" }, select: sel });
  }
  if (!order) return { ok: false, status: ref.orderId || ref.label ? 404 : 400, error: ref.orderId || ref.label ? "not_found" : "bad_request" };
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
  const where = booth ? (order.booth?.name ?? "บูธ") : `ร้าน${order.table?.name ? ` ${order.table.name}` : ""}`;
  const cash = order.payments.some((p) => p.method !== "PROMPTPAY");
  const staff = order.soldById ? await prisma.staff.findUnique({ where: { id: order.soldById }, select: { deviceNo: true } }) : null;
  const sent = await sendDiscordFile(url, slipCaption({ label, where, transfer, by: order.soldByName, method: cash ? "พร้อมเพย์ + เงินสด" : "พร้อมเพย์", device: staff?.deviceNo }), { bytes, name: `slip-${label.replace(/[^\w-]/g, "") || "bill"}.${kind.ext}`, mime: kind.mime });
  if (!sent) return { ok: false, status: 502, error: "send_failed" };
  recent.set(key, now);
  return { ok: true };
}

const sel = { id: true, no: true, queueNo: true, status: true, boothId: true, soldById: true, soldByName: true, table: { select: { name: true } }, booth: { select: { name: true, prefix: true } }, payments: { select: { method: true, amount: true } } } as const;
