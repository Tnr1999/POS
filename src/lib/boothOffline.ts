/**
 * Booth offline sales: pure rules + the tiny bit of storage they live in.
 * A sale made with no connection is kept on the device and sent later with the SAME submission id,
 * so the server can never book it twice. Booth only: the restaurant side has no offline mode.
 */

export type OfflinePart = { method: "CASH" | "PROMPTPAY"; amount: number; received?: number };
export type OfflineSale = {
  submissionId: string;
  boothId: string;
  /** device clock, ms: when the customer paid */
  at: number;
  lines: { menuItemId: string; qty: number; picks: { group: string; choice: string }[] }[];
  method?: "CASH" | "PROMPTPAY";
  received?: number;
  discount?: number;
  payments?: OfflinePart[];
  /** what the customer was charged, satang (the server checks it still matches the menu) */
  total: number;
  change: number;
  /** the number shown to the customer while offline, e.g. "A-3" */
  ticket: string;
  state: "pending" | "held";
  error?: string;
};
export type SyncedSale = { ticket: string; label: string; total: number; at: number };

const KEY = (boothId: string) => `pos-offline-sales:${boothId}`;
const DONE = (boothId: string) => `pos-offline-synced:${boothId}`;
const TICKET = (boothId: string, day: string) => `pos-offline-ticket:${boothId}:${day}`;

/** The provisional number for the n-th offline sale of the day on this device. Dashed so it is never mistaken for a real queue number. */
export const ticketLabel = (prefix: string, n: number) => `${prefix}-${n}`;

/** What the offline sales already took out of each tracked item on THIS device (other devices' sales are unknown until sync). */
export function pendingQty(queue: OfflineSale[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of queue) for (const l of s.lines) m.set(l.menuItemId, (m.get(l.menuItemId) ?? 0) + l.qty);
  return m;
}

export const pendingTotal = (queue: OfflineSale[]) => queue.reduce((s, q) => s + q.total, 0);

/** Parse stored JSON defensively: a damaged value must never break the sell screen. */
export function parseQueue(raw: string | null): OfflineSale[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((s) => s && typeof s.submissionId === "string" && Array.isArray(s.lines)) : [];
  } catch {
    return [];
  }
}

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

// ---- storage (localStorage; every call is guarded: Safari private mode and full disks throw) ----

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export function subscribeQueue(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => { if (e.key?.startsWith("pos-offline-")) cb(); };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(cb); window.removeEventListener("storage", onStorage); };
}

function read(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
function write(key: string, v: string): boolean { try { localStorage.setItem(key, v); return true; } catch { return false; } }

export const rawQueue = (boothId: string) => read(KEY(boothId));
export const rawSynced = (boothId: string) => read(DONE(boothId));

/** Returns false if the device refused to store it (the caller must then NOT pretend the sale is safe). */
export function saveQueue(boothId: string, q: OfflineSale[]): boolean {
  const ok = write(KEY(boothId), JSON.stringify(q));
  emit();
  return ok;
}

export function rememberSynced(boothId: string, s: SyncedSale) {
  const prev = (() => { try { return JSON.parse(read(DONE(boothId)) ?? "[]") as SyncedSale[]; } catch { return []; } })();
  write(DONE(boothId), JSON.stringify([s, ...prev].slice(0, 10)));
  emit();
}

export function nextTicket(boothId: string, prefix: string, day: string): string {
  const n = (Number(read(TICKET(boothId, day))) || 0) + 1;
  write(TICKET(boothId, day), String(n));
  return ticketLabel(prefix, n);
}
