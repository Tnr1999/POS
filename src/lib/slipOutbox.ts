/**
 * Slip photos waiting to be sent, kept in memory only (never on disk) while the app is open. A photo that could not be sent because there is
 * no signal, or because the bill has not reached the server yet, is tried again by itself every 15 seconds. Anything else (Discord slow or
 * down, sign-in expired, ...) stops and waits for a person, with the reason. Pure logic + a small store; the pages only read it.
 */
export type SlipRef = { orderId?: string; boothId?: string; submissionId?: string };
export type SlipStatus = "sending" | "sent" | "waiting" | "failed";
/** why it is not sent (see slipText in useSlip) */
export type SlipReason = "network" | "bill_not_synced" | "login" | "not_set" | "not_transfer" | "photo" | "discord" | "unsure" | "gave_up" | "server";
type Entry = { key: string; label: string; url: string; blob: Blob; ref: SlipRef; status: SlipStatus; reason?: SlipReason; tries: number };

/** automatic attempts before it stops and asks a person: 40 x 15 s = 10 minutes */
export const SLIP_MAX_TRIES = 40;
const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
let version = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const emit = () => { version++; listeners.forEach((l) => l()); };

export const subscribeSlips = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const slipVersion = () => version;
export const slipStatus = (key: string): { status: SlipStatus; reason?: SlipReason } | null => { const e = entries.get(key); return e ? { status: e.status, reason: e.reason } : null; };
/** Photos not delivered yet: the sell screens say "slip still waiting" so nobody closes the app on them. */
export const pendingSlips = (): { key: string; label: string; status: SlipStatus; reason?: SlipReason; canRetry: boolean }[] =>
  [...entries.values()].filter((e) => e.status !== "sent").map((e) => ({ key: e.key, label: e.label, status: e.status, reason: e.reason, canRetry: e.status !== "sending" && e.blob.size > 0 }));
export const slipsPending = () => pendingSlips().length;

/** What the server's answer means. "waiting" = try again by itself; "failed" = a person decides. */
export function classify(httpStatus: number, byBill: boolean): { status: SlipStatus; reason: SlipReason } {
  if (httpStatus === 0) return { status: "waiting", reason: "network" };
  if (httpStatus === 404 && byBill) return { status: "waiting", reason: "bill_not_synced" };
  if (httpStatus === 401) return { status: "failed", reason: "login" };
  if (httpStatus === 503) return { status: "failed", reason: "not_set" };
  if (httpStatus === 504) return { status: "failed", reason: "unsure" };
  if (httpStatus === 502) return { status: "failed", reason: "discord" };
  if (httpStatus === 413 || httpStatus === 415 || httpStatus === 400) return { status: "failed", reason: "photo" };
  if (httpStatus === 422 || httpStatus === 404) return { status: "failed", reason: "not_transfer" };
  return { status: "failed", reason: "server" };
}

async function post(e: Entry): Promise<{ status: SlipStatus; reason?: SlipReason }> {
  const form = new FormData();
  for (const [k, v] of Object.entries(e.ref)) if (v) form.set(k, v);
  form.set("file", e.blob, "slip.jpg");
  try {
    const r = await fetch(e.url, { method: "POST", body: form });
    if (r.ok) return { status: "sent" };
    return classify(r.status, !!e.ref.submissionId);
  } catch { return { status: "waiting", reason: "network" }; }
}

async function attempt(e: Entry) {
  if (e.status === "sending") return;
  e.status = "sending"; e.tries++; emit();
  const r = await post(e);
  e.status = r.status; e.reason = r.reason;
  if (r.status === "waiting" && e.tries >= SLIP_MAX_TRIES) { e.status = "failed"; e.reason = "gave_up"; } // tell the person, stop hammering
  if (r.status === "sent") e.blob = new Blob(); // delivered: free the photo
  emit();
  ensureTimer();
}

function ensureTimer() {
  const waiting = [...entries.values()].some((e) => e.status === "waiting");
  if (waiting && !timer) timer = setInterval(() => { for (const e of entries.values()) if (e.status === "waiting") void attempt(e); ensureTimer(); }, 15_000);
  if (!waiting && timer) { clearInterval(timer); timer = null; }
}

/** Queue (or replace) the photo for one bill and send it. Pressing again while it is sending does nothing. `label` is what the cashier calls the bill. */
export function submitSlip(key: string, url: string, blob: Blob, ref: SlipRef, label: string): void {
  const old = entries.get(key);
  if (old?.status === "sending") return;
  const e: Entry = { key, label, url, blob, ref, status: "waiting", tries: 0 };
  entries.set(key, e);
  void attempt(e);
}
/** "ส่งอีกครั้ง": the same photo again (a person asked, so the automatic count starts over) */
export function retrySlip(key: string): void { const e = entries.get(key); if (e && e.status !== "sending" && e.blob.size > 0) { e.tries = 0; void attempt(e); } }
export function retryAllSlips(): void { for (const e of entries.values()) if (e.status !== "sent") retrySlip(e.key); }
