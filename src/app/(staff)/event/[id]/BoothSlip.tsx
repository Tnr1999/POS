"use client";

import { useRef } from "react";
import { slipMessage, useSlip } from "@/lib/useSlip";
import { syncedLabelFor } from "@/lib/boothOffline";

/**
 * Booth done screen: after a transfer, photograph the slip and it goes to the Discord slip room with the bill number and amount.
 * Never required - "ขายต่อ" stays right below. Shown only for bills with a transfer, and only when the slip room is set up.
 */
export function BoothSlip({ boothId, orderId, queueLabel, enabled }: { boothId: string; orderId: string; queueLabel: string; enabled: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const { view, reason, pick, retry } = useSlip(orderId || `t:${boothId}:${queueLabel}`, "/event/slip", () => (orderId ? { orderId } : (() => { const l = syncedLabelFor(boothId, queueLabel); return l ? { boothId, label: l } : null; })()));
  if (!enabled) return null;
  const busy = view === "preparing" || view === "sending";
  const again = view === "sent" ? "ถ่ายใหม่" : "ถ่ายสลิป";
  return (
    <div className="no-print mt-3 flex items-center gap-3 rounded-2xl bg-slip px-4 py-3 shadow-[inset_0_0_0_1.5px_var(--color-edge)]">
      <div className="min-w-0 flex-1">
        <p className="font-bold leading-[1.35]">สลิป</p>
        <p role="status" aria-live="polite" className={`text-sm leading-[1.4] ${view === "failed" ? "text-chili-deep" : view === "waiting" ? "text-mustard" : "text-ink-soft"}`}>{slipMessage(view, reason)}</p>
      </div>
      <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      {view === "waiting" && orderId !== undefined ? <button type="button" className="btn shrink-0 whitespace-nowrap" onClick={retry}>ส่งอีกครั้ง</button>
        : <button type="button" className="btn shrink-0 whitespace-nowrap" disabled={busy} onClick={() => input.current?.click()}>{busy ? "กำลังส่ง…" : again}</button>}
    </div>
  );
}
