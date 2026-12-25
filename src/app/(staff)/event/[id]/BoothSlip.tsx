"use client";

import { useRef } from "react";
import { slipMessage, useSlip } from "@/lib/useSlip";
import { syncedLabelFor } from "@/lib/boothOffline";
import { IconCamera, IconCheck, IconWarn } from "@/components/icons";

/**
 * Booth done screen: after a transfer, photograph the slip and it goes to the Discord slip room with the bill number and amount.
 * Never required - "ขายต่อ" stays right below. Shown only for bills with a transfer, and only when the slip room is set up.
 */
export function BoothSlip({ boothId, orderId, queueLabel, enabled }: { boothId: string; orderId: string; queueLabel: string; enabled: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const { view, reason, pick, retry } = useSlip(orderId || `t:${boothId}:${queueLabel}`, "/event/slip", () => (orderId ? { orderId } : (() => { const l = syncedLabelFor(boothId, queueLabel); return l ? { boothId, label: l } : null; })()));
  if (!enabled) return null;
  const busy = view === "preparing" || view === "sending";
  const ok = view === "sent";
  const bad = view === "waiting" || view === "failed";
  const msg = slipMessage(view, reason);
  const [head, sub] = ok ? ["ส่งสลิปแล้ว", "อยู่ในห้องสลิป"] : view === "waiting" && reason !== "bill_not_synced" ? ["ยังส่งไม่ได้", "เน็ตหลุด"] : [null, msg];
  return (
    <div className={`no-print my-2.5 flex items-center gap-3 rounded-2xl py-2 pl-3.5 pr-2 ${ok ? "bg-herb-wash shadow-[inset_0_0_0_1.5px_var(--color-herb)]" : bad ? "bg-chili-wash shadow-[inset_0_0_0_1.5px_var(--color-chili)]" : "bg-slip shadow-[inset_0_0_0_1.5px_var(--color-edge)]"}`}>
      {ok && <IconCheck width={22} height={22} className="shrink-0 text-herb" />}
      {bad && <IconWarn width={22} height={22} className="shrink-0 text-chili-deep" />}
      <div className="min-w-0 flex-1">
        <p className={`text-[0.9375rem] font-medium leading-[1.35] ${bad ? "text-chili-deep" : ""}`}>{head ?? "สลิป"}</p>
        <p role="status" aria-live="polite" className={`text-[0.8125rem] leading-[1.4] ${bad ? "text-chili-deep" : "text-ink-soft"}`}>{sub}</p>
      </div>
      <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      {view === "waiting" && reason !== "bill_not_synced" ? <button type="button" className="btn h-12 shrink-0 gap-1.5 whitespace-nowrap" onClick={retry}>ส่งอีกครั้ง</button>
        : <button type="button" className="btn h-12 shrink-0 gap-1.5 whitespace-nowrap" disabled={busy} onClick={() => input.current?.click()}><IconCamera width={20} height={20} aria-hidden="true" />{busy ? "กำลังส่ง…" : ok ? "ถ่ายใหม่" : "ถ่ายสลิป"}</button>}
    </div>
  );
}
