/** Messages for the Discord channels and the (never-throwing) sender. No secrets and no database here, so it can be tested. */

import { baht as satangToBaht } from "./money";

/** All amounts here are satang (as stored). */
export type PayLine = { method: string; amount: number };
const baht = (n: number) => `฿${satangToBaht(n)}`;
const METHOD: Record<string, string> = { CASH: "เงินสด", PROMPTPAY: "เงินโอน" };

/** User text (menu names, notes, reasons) goes into a message: no @-mentions, no line breaks, bounded. */
export function clean(s: string | null | undefined, max = 80): string {
  return (s ?? "").replace(/[\r\n]+/g, " ").replace(/@/g, "@\u200b").replace(/[`*_~|>]/g, "").trim().slice(0, max);
}

/** "เงินสด ฿500 + เงินโอน ฿330". Staff check the slip themselves and post it in the group, so nothing is claimed about confirmation. */
export function payText(pays: PayLine[]): string {
  const order = [...pays].sort((a, b) => (a.method === "CASH" ? -1 : 1) - (b.method === "CASH" ? -1 : 1));
  return order.map((p) => `${METHOD[p.method] ?? p.method} ${baht(p.amount)}`).join(" + ");
}

export function paidMessage(x: { label: string; where: string; pays: PayLine[]; total: number; discount?: number | null; offline?: boolean }): string {
  const pays = x.pays.length ? x.pays : [{ method: "CASH", amount: x.total }];
  return `บิล ${clean(x.label, 20)} · ${clean(x.where, 40)} · ${payText(pays)}${x.discount && x.discount > 0 ? ` · ลด ${baht(x.discount)}` : ""}${x.offline ? " · ขายตอนเน็ตหลุด" : ""}`;
}

export function voidMessage(x: { label: string; where: string; total: number; reason?: string | null; refund?: boolean; by?: string | null }): string {
  return `${x.refund ? "คืนเงิน" : "ยกเลิกบิล"} ${clean(x.label, 20)} · ${clean(x.where, 40)} · ${baht(x.total)}${x.by ? ` · โดย ${clean(x.by, 40)}` : ""}${x.reason ? ` · เหตุผล: ${clean(x.reason, 100)}` : ""}`;
}

export function closeMessage(x: { where: string; day: string; bills: number; cash: number; transfer: number; counted: number; expected: number; diff: number }): string {
  return [
    `สรุปปิดยอด ${clean(x.where, 40)} · ${x.day}`,
    `บิล ${x.bills} · เงินสด ${baht(x.cash)} · เงินโอน ${baht(x.transfer)} · รวม ${baht(x.cash + x.transfer)}`,
    `นับเงินสดได้ ${baht(x.counted)} (ควรมี ${baht(x.expected)}${x.diff === 0 ? ", ตรง" : x.diff > 0 ? `, เกิน ${baht(x.diff)}` : `, ขาด ${baht(-x.diff)}`})`,
  ].join("\n");
}

/** Cash counted at closing is not what it should be (never sent when it matches). */
export function cashOffMessage(x: { where: string; day: string; diff: number; counted: number; expected: number }): string {
  return `เงินสดไม่ตรง ${clean(x.where, 40)} · ${x.day} · ${x.diff < 0 ? "ขาด" : "เกิน"} ${baht(Math.abs(x.diff))} (นับได้ ${baht(x.counted)} ควรมี ${baht(x.expected)})`;
}

/** An item crossed the low line with this sale, or ran out. */
export function lowStockMessage(x: { where: string; name: string; left: number }): string {
  return x.left <= 0 ? `หมดแล้ว ${clean(x.name, 60)} · ${clean(x.where, 40)}` : `ใกล้หมด ${clean(x.name, 60)} เหลือ ${x.left} · ${clean(x.where, 40)}`;
}

/** Which of the items sold just now crossed a line: from above the low line to at or under it, or from in stock to none. */
export function crossings(sold: { name: string; qty: number; after: number }[], low: number): { name: string; left: number }[] {
  const out: { name: string; left: number }[] = [];
  for (const s of sold) {
    const before = s.after + s.qty;
    if ((before > low && s.after <= low) || (before > 0 && s.after <= 0)) out.push({ name: s.name, left: Math.max(0, s.after) });
  }
  return out;
}

/** A new order for the kitchen or the bar. The words "Kitchen order" / "Bar order" lead the message so a voice bot can read it out. */
export function orderContent(station: "KITCHEN" | "BAR", where: string): string {
  return `${station === "KITCHEN" ? "Kitchen order" : "Bar order"} ${clean(where, 40)}`.trim();
}

export type OrderLine = { name: string; qty: number; note?: string | null };
export function orderEmbed(station: "KITCHEN" | "BAR", lines: OrderLine[], note?: string | null) {
  const text = lines.map((l) => `${l.qty} × ${clean(l.name, 60)}${l.note ? ` (${clean(l.note, 60)})` : ""}`).join("\n");
  return { title: station === "KITCHEN" ? "Kitchen" : "Bar", description: (text + (note ? `\nหมายเหตุ: ${clean(note, 100)}` : "")).slice(0, 3500) };
}

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{ status: number; headers: { get(n: string): string | null }; json(): Promise<unknown> }>;

/** One Discord webhook post. Never throws, never logs the link. A 429 waits retry_after (at most 5 s) and tries once more. */
export async function sendDiscord(url: string | undefined, content: string, extra: { embeds?: { title: string; description: string }[] } | null = null, fetchImpl: Fetch = fetch as unknown as Fetch, wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<boolean> {
  if (!url) return false;
  const body = JSON.stringify({ content: content.slice(0, 1900), ...(extra?.embeds ? { embeds: extra.embeds } : {}), allowed_mentions: { parse: [] } });
  for (let attempt = 0; attempt < 2; attempt++) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 4000);
    try {
      const r = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" }, body, signal: ac.signal });
      if (r.status >= 200 && r.status < 300) return true;
      if (r.status !== 429 || attempt === 1) return false;
      let secs = Number(r.headers.get("retry-after")) || 0;
      try { const j = (await r.json()) as { retry_after?: number }; if (typeof j?.retry_after === "number") secs = j.retry_after; } catch { /* header only */ }
      await wait(Math.min(5000, Math.max(250, secs * 1000)));
    } catch {
      return false;
    } finally {
      clearTimeout(t);
    }
  }
  return false;
}
