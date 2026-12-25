/**
 * Slip photos waiting to be sent, kept in memory only (never on disk) while the app is open. A photo that could not be sent (no signal,
 * or the bill is not in the system yet) is tried again by itself every 15 seconds. Pure logic + a small store; the page only reads it.
 */
export type SlipRef = { orderId?: string; boothId?: string; label?: string };
export type SlipStatus = "sending" | "sent" | "waiting" | "failed";
type Entry = { key: string; url: string; blob: Blob; ref: () => SlipRef | null; status: SlipStatus; reason?: string; tries: number };

const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
let version = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const emit = () => { version++; listeners.forEach((l) => l()); };

export const subscribeSlips = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const slipVersion = () => version;
export const slipStatus = (key: string): { status: SlipStatus; reason?: string } | null => { const e = entries.get(key); return e ? { status: e.status, reason: e.reason } : null; };
/** Photos not delivered yet (sending, waiting or failed): the screens say "slip still waiting". */
export const slipsPending = () => [...entries.values()].filter((e) => e.status !== "sent").length;

/** "waiting" = try again by itself (no signal, bill not synced yet, server busy); "failed" = needs a person (not set up, not a transfer bill, ...). */
export function classify(httpStatus: number): { status: SlipStatus; reason: string } {
  if (httpStatus === 0 || httpStatus === 404 || httpStatus === 429 || httpStatus >= 500 && httpStatus !== 503) return { status: "waiting", reason: httpStatus === 404 ? "bill_not_synced" : "network" };
  if (httpStatus === 503) return { status: "failed", reason: "not_set" };
  return { status: "failed", reason: "rejected" };
}

async function post(e: Entry): Promise<{ status: SlipStatus; reason?: string }> {
  const ref = e.ref();
  if (!ref) return { status: "waiting", reason: "bill_not_synced" };
  const form = new FormData();
  for (const [k, v] of Object.entries(ref)) if (v) form.set(k, v);
  form.set("file", e.blob, "slip.jpg");
  try {
    const r = await fetch(e.url, { method: "POST", body: form });
    if (r.ok) return { status: "sent" };
    return classify(r.status);
  } catch { return { status: "waiting", reason: "network" }; }
}

async function attempt(e: Entry) {
  if (e.status === "sending") return;
  e.status = "sending"; e.tries++; emit();
  const r = await post(e);
  e.status = r.status; e.reason = r.reason;
  if (r.status === "sent") { /* keep the entry for its state; free the photo */ e.blob = new Blob(); }
  emit();
  ensureTimer();
}

function ensureTimer() {
  const waiting = [...entries.values()].some((e) => e.status === "waiting");
  if (waiting && !timer) timer = setInterval(() => { for (const e of entries.values()) if (e.status === "waiting" && e.tries < 80) void attempt(e); ensureTimer(); }, 15_000);
  if (!waiting && timer) { clearInterval(timer); timer = null; }
}

/** Queue (or replace) the photo for one bill and send it. Pressing again while it is sending does nothing. */
export function submitSlip(key: string, url: string, blob: Blob, ref: () => SlipRef | null): void {
  const old = entries.get(key);
  if (old?.status === "sending") return;
  const e: Entry = { key, url, blob, ref, status: "waiting", tries: 0 };
  entries.set(key, e);
  void attempt(e);
}
/** "ส่งอีกครั้ง" */
export function retrySlip(key: string): void { const e = entries.get(key); if (e && e.status !== "sending" && e.blob.size > 0) void attempt(e); }
