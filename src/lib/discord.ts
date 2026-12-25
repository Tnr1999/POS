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

export type SoldItem = { name: string; qty: number; note?: string | null };
/** "เบียร์ x6, ข้าวผัด x2 (ไม่เผ็ด)": every item of the bill (cancelled ones are left out by the caller), menu options/notes in brackets. */
export function itemEntries(items: SoldItem[]): string[] {
  return items.map((l) => `${clean(l.name, 60)} x${l.qty}${l.note ? ` (${clean(l.note, 60)})` : ""}`);
}

const billHead = (x: { label: string; where: string; pays: PayLine[]; total: number; discount?: number | null; offline?: boolean }) => {
  const pays = x.pays.length ? x.pays : [{ method: "CASH", amount: x.total }];
  return `บิล ${clean(x.label, 20)} · ${clean(x.where, 40)} · ${payText(pays)}${x.discount && x.discount > 0 ? ` · ลด ${baht(x.discount)}` : ""}${x.offline ? " · ขายตอนเน็ตหลุด" : ""}`;
};

/** The bill line and, under it, what was sold. Never cut: a bill longer than one Discord message comes back as several parts (each says whose bill it is). */
export function paidParts(x: { label: string; where: string; pays: PayLine[]; total: number; discount?: number | null; offline?: boolean; items?: SoldItem[] }, limit = 1900): string[] {
  const head = billHead(x);
  const entries = itemEntries(x.items ?? []);
  if (entries.length === 0) return [head];
  const parts: string[] = [];
  let cur = head;
  let line = "";
  const flush = () => { if (line) { cur += `\n${line}`; line = ""; } };
  for (const e of entries) {
    if (line && cur.length + 1 + line.length + 2 + e.length > limit) {
      flush(); parts.push(cur); cur = `บิล ${clean(x.label, 20)} (ต่อ)`;
    }
    if (!line && cur.length + 1 + e.length > limit) { parts.push(cur); cur = `บิล ${clean(x.label, 20)} (ต่อ)`; }
    line = line ? `${line}, ${e}` : e;
  }
  flush(); parts.push(cur);
  return parts;
}

export function paidMessage(x: Parameters<typeof paidParts>[0]): string { return paidParts(x, 1_000_000).join("\n"); }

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
  // Up to 4 tries. 429: wait as Discord says (at most 60 s). 5xx: wait 2 s. Another 4xx: give up. Timeout or lost connection: do NOT send again - it may have arrived.
  for (let attempt = 1; attempt <= 4; attempt++) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 4000);
    let status = 0;
    let retryAfter = 0;
    try {
      const r = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" }, body, signal: ac.signal });
      status = r.status;
      if (status === 429) {
        retryAfter = Number(r.headers.get("retry-after")) || 0;
        try { const j = (await r.json()) as { retry_after?: number }; if (typeof j?.retry_after === "number") retryAfter = j.retry_after; } catch { /* header only */ }
      }
    } catch {
      return false;
    } finally {
      clearTimeout(t);
    }
    if (status >= 200 && status < 300) return true;
    if (attempt === 4 || (status !== 429 && status < 500)) return false;
    await wait(status === 429 ? Math.min(60_000, Math.max(250, retryAfter * 1000)) : 2000);
  }
  return false;
}

/** Cut lines into messages of at most `limit` characters (a single longer line is shortened). */
export function chunkLines(lines: string[], limit = 1900): string[] {
  const out: string[] = [];
  let cur = "";
  for (const raw of lines) {
    const l = raw.slice(0, limit);
    if (cur && cur.length + 1 + l.length > limit) { out.push(cur); cur = ""; }
    cur = cur ? `${cur}\n${l}` : l;
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Lines for the same room that arrive close together (default 1.5 s) go out as one message, so a burst (say 40 offline bills
 * landing at once) cannot hit Discord's rate limit and lose messages. The promise settles when the message holding the line was sent,
 * so a server that waits for it stays alive until then.
 */
export function createBatcher(send: (url: string, text: string) => Promise<unknown>, windowMs = 1500, limit = 1900) {
  const open = new Map<string, { lines: string[]; done: Promise<void> }>();
  return (url: string, line: string): Promise<void> => {
    let b = open.get(url);
    if (!b) {
      const lines: string[] = [];
      const done = new Promise<void>((resolve) => {
        setTimeout(async () => {
          open.delete(url);
          try { for (const text of chunkLines(lines, limit)) await send(url, text); } catch { /* never matters */ }
          resolve();
        }, windowMs);
      });
      b = { lines, done };
      open.set(url, b);
    }
    b.lines.push(line);
    return b.done;
  };
}

/** Low-stock alerts from what the sale itself recorded (stock movements: change and balance after), not from the stock as it is now - so sales on several devices at once neither repeat nor skip one. */
export function crossingsFromMovements(rows: { name: string; delta: number; balance: number }[], low: number): { name: string; left: number }[] {
  return crossings(rows.filter((r) => r.delta < 0).map((r) => ({ name: r.name, qty: -r.delta, after: r.balance })), low);
}

/**
 * What goes above a slip photo in the slip room. Line 1 (bold): where, bill number, and the amount; a split bill says how much of the bill was
 * transferred. Line 2: how it was paid, who sold it, which device. User text is cleaned (no mentions, no line breaks).
 */
export function slipCaption(x: { label: string; where: string; transfer: number; total?: number; by?: string | null; method?: string; device?: number | null }): string {
  const amount = x.total !== undefined && x.total > x.transfer ? `โอน ${baht(x.transfer)} จากบิล ${baht(x.total)}` : baht(x.transfer);
  const second = [x.method ?? "พร้อมเพย์", x.by ? clean(x.by, 40) : "", x.device ? `เครื่อง ${x.device}` : ""].filter(Boolean).join(" · ");
  return `**${clean(x.where, 40)} · บิล ${clean(x.label, 20)} · ${amount}**\n${second}`;
}

/** The first bytes decide what a file is: only photos are accepted (never trust the name or the type the browser says). */
export function imageKind(b: Uint8Array): { mime: string; ext: string } | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { mime: "image/png", ext: "png" };
  if (b.length > 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}

/**
 * One photo to a webhook (multipart). Never throws, never logs the link. 429: waits what Discord says (at most 5 s) and tries once more.
 * "timeout" = no answer in 9 s: it may have arrived, so it is never retried here (the person decides). "limited" = Discord says wait (429) twice.
 * "failed" = Discord did not take it.
 */
export async function sendDiscordFile(url: string | undefined, content: string, file: { bytes: Uint8Array; name: string; mime: string }, fetchImpl: typeof fetch = fetch): Promise<"ok" | "timeout" | "limited" | "gone" | "failed"> {
  if (!url) return "failed";
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const form = new FormData();
      form.set("payload_json", JSON.stringify({ content: content.slice(0, 1900), allowed_mentions: { parse: [] } }));
      form.set("files[0]", new Blob([file.bytes as BlobPart], { type: file.mime }), file.name);
      const r = await fetchImpl(url, { method: "POST", body: form, signal: AbortSignal.timeout(9000) });
      if (r.status >= 200 && r.status < 300) return "ok";
      if (r.status === 429 && attempt === 2) return "limited"; // still told to wait: the phone tries again later by itself
      if (r.status === 429 && attempt === 1) { const wait = Number(r.headers.get("retry-after")) || 1; await new Promise((res) => setTimeout(res, Math.min(5, wait) * 1000)); continue; }
      if (r.status === 404 || r.status === 401) return "gone"; // the room's sender was deleted in Discord
      return "failed";
    } catch (e) { return e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError") ? "timeout" : "failed"; }
  }
  return "failed";
}
