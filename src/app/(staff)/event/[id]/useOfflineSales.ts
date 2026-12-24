"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  acknowledgeSynced, nextTicket, parseDeviceNo, parseQueue, queuedTicket, rawDeviceNo, saveDeviceNo, rawQueue, rawSynced, rememberSynced, saveQueue, subscribeQueue, withTimeout,
  type OfflineSale, type SyncedSale,
} from "@/lib/boothOffline";
import { boothSaleAction } from "../actions";

const EMPTY = "";
const onlineStore = {
  subscribe(cb: () => void) { window.addEventListener("online", cb); window.addEventListener("offline", cb); return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); }; },
};

/**
 * Booth offline selling. Sales that could not reach the server are kept on the device (one queue per booth)
 * and sent one by one, oldest first, whenever the connection is back. A sale is only removed from the queue
 * once the server has confirmed it; the same submission id is reused so a lost answer can never book it twice.
 * A sale the server refuses stays in the queue as "held" with the reason, never silently dropped.
 */
export function useOfflineSales(boothId: string, onSynced: () => void, lockedDeviceNo: number | null = null) {
  const rawQ = useSyncExternalStore((cb) => subscribeQueue(cb), () => rawQueue(boothId) ?? EMPTY, () => EMPTY);
  const rawS = useSyncExternalStore((cb) => subscribeQueue(cb), () => rawSynced(boothId) ?? EMPTY, () => EMPTY);
  const queue = useMemo(() => parseQueue(rawQ || null), [rawQ]);
  const synced = useMemo<SyncedSale[]>(() => { try { return JSON.parse(rawS || "[]"); } catch { return []; } }, [rawS]);
  const localNo = parseDeviceNo(useSyncExternalStore((cb) => subscribeQueue(cb), () => rawDeviceNo() ?? EMPTY, () => EMPTY) || null);
  // A seller's own number (set by the owner, travels with the signed-in page) always wins over what this device remembers.
  const deviceNo = lockedDeviceNo ?? localNo;
  const online = useSyncExternalStore(onlineStore.subscribe, () => navigator.onLine, () => true);
  const [syncing, setSyncing] = useState(false);
  const busy = useRef(false);
  const onSyncedRef = useRef(onSynced);
  useEffect(() => { onSyncedRef.current = onSynced; });

  const syncOnce = useCallback(async () => {
    if (busy.current || !navigator.onLine) return;
    // Read fresh from storage: another tab of the same booth may have changed it.
    let q = parseQueue(rawQueue(boothId));
    if (!q.some((s) => s.state === "pending")) return;
    busy.current = true;
    setSyncing(true);
    let sent = 0;
    try {
      for (const s of q.filter((x) => x.state === "pending")) {
        let r;
        try {
          r = await withTimeout(boothSaleAction({
            boothId, submissionId: s.submissionId, lines: s.lines,
            ...(s.payments ? { payments: s.payments } : { method: s.method }),
            ...(s.received !== undefined ? { received: s.received } : {}),
            ...(s.discount ? { discount: s.discount } : {}),
            offline: { at: s.at, expectedTotal: s.total, ticket: s.ticket, ...(s.accept ? { accept: true } : {}) },
          }), 20000);
        } catch {
          break; // no answer: stop and try again later, keeping everything
        }
        q = parseQueue(rawQueue(boothId));
        if (r.ok) {
          rememberSynced(boothId, { ticket: s.ticket, label: r.queueLabel, total: r.total, at: s.at, ...(r.notice ? { notice: r.notice } : {}) });
          saveQueue(boothId, q.filter((x) => x.submissionId !== s.submissionId));
          sent += 1;
        } else {
          saveQueue(boothId, q.map((x) => (x.submissionId === s.submissionId ? { ...x, state: "held" as const, error: r.error, code: "code" in r ? r.code : undefined } : x)));
        }
      }
    } finally {
      busy.current = false;
      setSyncing(false);
    }
    if (sent > 0) onSyncedRef.current();
  }, [boothId]);

  // Try when the connection returns, when the tab comes back, and every few seconds while anything waits.
  useEffect(() => {
    const go = () => void syncOnce();
    window.addEventListener("online", go);
    document.addEventListener("visibilitychange", go);
    const t = setInterval(go, 6000);
    go();
    return () => { window.removeEventListener("online", go); document.removeEventListener("visibilitychange", go); clearInterval(t); };
  }, [syncOnce]);

  /** Keep a sale on the device. Returns its ticket, or null if the device would not store it. */
  const enqueue = useCallback((sale: Omit<OfflineSale, "ticket" | "state" | "boothId">, device: number, day: string): string | null => {
    const q = parseQueue(rawQueue(boothId));
    const have = queuedTicket(q, sale.submissionId);
    if (have) return have; // the same sale saved twice (e.g. from a page that was left): one ticket
    const ticket = nextTicket(boothId, device, day);
    const ok = saveQueue(boothId, [...q, { ...sale, boothId, ticket, state: "pending" }]);
    return ok ? ticket : null;
  }, [boothId]);

  const retry = useCallback((submissionId: string, accept = false) => {
    saveQueue(boothId, parseQueue(rawQueue(boothId)).map((x) => (x.submissionId === submissionId ? { ...x, state: "pending" as const, error: undefined, code: undefined, ...(accept ? { accept: true } : {}) } : x)));
    void syncOnce();
  }, [boothId, syncOnce]);

  /** Hand in whatever is waiting, then resolve (used just before this device is sent to the login page). */
  const flush = useCallback(async () => {
    for (let i = 0; i < 40 && busy.current; i++) await new Promise((r) => setTimeout(r, 500));
    await syncOnce();
  }, [syncOnce]);

  return { flush, queue, synced, online, syncing, enqueue, retry, deviceNo, setDeviceNo: saveDeviceNo, acknowledge: () => acknowledgeSynced(boothId) };
}
