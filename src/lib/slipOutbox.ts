/**
 * Slip photos waiting to be sent, kept in memory only (never on disk) while the app is open. A photo that could not be sent because there is
 * no signal, or because the bill has not reached the server yet, is tried again by itself every 15 seconds. Anything else (Discord slow or
 * down, sign-in expired, ...) stops and waits for a person, with the reason. Pure logic + a small store; the pages only read it.
 */
export type SlipRef = { orderId?: string; boothId?: string; submissionId?: string };
export type SlipStatus = "sending" | "sent" | "waiting" | "failed";
/** why it is not sent (see slipText in useSlip) */
export type SlipReason = "network" | "bill_not_synced" | "login" | "not_set" | "not_transfer" | "photo" | "discord" | "room_gone" | "unsure" | "busy" | "gave_up" | "server";
type Entry = { key: string; label: string; url: string; blob: Blob; ref: SlipRef; status: SlipStatus; reason?: SlipReason; tries: number; /** when this attempt series began (ms) */ since: number; /** the offline bill is known to be on the server */ found: boolean };
export type SlipSide = "SHOP" | "EVENT";
const sideOf = (url: string): SlipSide => (url.startsWith("/shop") ? "SHOP" : "EVENT");
/** the bar appears only for slips that did not go through, or that are taking longer than this (ms): a normal send finishes before anyone sees it */
export const SLIP_BAR_AFTER_MS = 5000;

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
export type PendingSlip = { key: string; label: string; status: SlipStatus; reason?: SlipReason; canRetry: boolean };
/** `side` keeps the restaurant's slips off the booth screen and the other way round (an owner can work on both). */
export const pendingSlips = (side?: SlipSide, now = Date.now()): PendingSlip[] =>
  [...entries.values()]
    .filter((e) => e.status !== "sent" && (!side || sideOf(e.url) === side) && (e.status === "failed" || now - e.since > SLIP_BAR_AFTER_MS))
    .map((e) => ({ key: e.key, label: e.label, status: e.status, reason: e.reason, canRetry: e.status !== "sending" && e.blob.size > 0 }));
export const slipsPending = (side?: SlipSide) => pendingSlips(side).length;
/** "ไม่ต้องส่งแล้ว": give up on this one (bill cancelled, photo unusable, it already arrived ...) so the bar can go away. */
export function dismissSlip(key: string): void { if (entries.delete(key)) { emit(); ensureTimer(); } }
/** the bill names in the bar: "2-01, 2-02 และอีก 10" */
export function slipNames(labels: string[], show = 2): string {
  return labels.length <= show ? labels.join(", ") : `${labels.slice(0, show).join(", ")} และอีก ${labels.length - show}`;
}

/** What the server's answer means. "waiting" = try again by itself; "failed" = a person decides. */
export function classify(httpStatus: number, byBill: boolean): { status: SlipStatus; reason: SlipReason } {
  if (httpStatus === 0) return { status: "waiting", reason: "network" };
  if (httpStatus === 429) return { status: "waiting", reason: "busy" }; // Discord says wait: the phone waits and sends again
  if (httpStatus === 404 && byBill) return { status: "waiting", reason: "bill_not_synced" };
  if (httpStatus === 401) return { status: "failed", reason: "login" };
  if (httpStatus === 503) return { status: "failed", reason: "not_set" };
  if (httpStatus === 504) return { status: "failed", reason: "unsure" };
  if (httpStatus === 410) return { status: "failed", reason: "room_gone" };
  if (httpStatus === 502) return { status: "failed", reason: "discord" };
  if (httpStatus === 413 || httpStatus === 415 || httpStatus === 400) return { status: "failed", reason: "photo" };
  if (httpStatus === 422 || httpStatus === 404) return { status: "failed", reason: "not_transfer" };
  return { status: "failed", reason: "server" };
}

async function post(e: Entry): Promise<{ status: SlipStatus; reason?: SlipReason }> {
  // An offline sale first: is the bill on the server yet? Only then is the photo uploaded (once), never again and again meanwhile.
  if (e.ref.submissionId && !e.found) {
    try {
      const r = await fetch(`${e.url}?${new URLSearchParams({ boothId: e.ref.boothId ?? "", submissionId: e.ref.submissionId })}`, { signal: AbortSignal.timeout(8000) }); // a question that never comes back must not hold every slip behind it
      if (!r.ok) return classify(r.status, true);
      if (!((await r.json()) as { found?: boolean }).found) return { status: "waiting", reason: "bill_not_synced" };
      e.found = true;
    } catch { return { status: "waiting", reason: "network" }; }
  }
  const form = new FormData();
  for (const [k, v] of Object.entries(e.ref)) if (v) form.set(k, v);
  form.set("file", e.blob, "slip.jpg");
  try {
    const r = await fetch(e.url, { method: "POST", body: form, signal: AbortSignal.timeout(25_000) }); // never hangs the queue; if it did arrive, the server does not post the same photo twice
    if (r.ok) return { status: "sent" };
    return classify(r.status, !!e.ref.submissionId);
  } catch { return { status: "waiting", reason: "network" }; }
}

/** One slip at a time: several slips together never hit Discord's limit at once. */
let chain: Promise<unknown> = Promise.resolve();

async function attempt(e: Entry) {
  if (e.status === "sending") return;
  // dismissed while it waited its turn: never sent
  const run = () => (entries.get(e.key) === e ? post(e) : Promise.resolve<{ status: SlipStatus; reason?: SlipReason }>({ status: "sent" }));
  e.status = "sending"; e.tries++; emit();
  const r = await (chain = chain.then(run, run));
  if (entries.get(e.key) !== e) return; // dismissed or replaced while sending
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
  const e: Entry = { key, label, url, blob, ref, status: "waiting", tries: 0, since: Date.now(), found: !ref.submissionId };
  entries.set(key, e);
  void attempt(e);
}
/** "ส่งอีกครั้ง": the same photo again (a person asked, so the automatic count starts over) */
export function retrySlip(key: string): void { const e = entries.get(key); if (e && e.status !== "sending" && e.blob.size > 0) { e.tries = 0; e.since = Date.now(); void attempt(e); } }
export function retryAllSlips(): void { for (const e of entries.values()) if (e.status !== "sent") retrySlip(e.key); }
