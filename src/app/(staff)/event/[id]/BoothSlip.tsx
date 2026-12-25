"use client";

import { useRef } from "react";
import { useSlip, useSlipReady } from "@/lib/useSlip";
import { IconCamera, IconCheck, IconWarn } from "@/components/icons";

/**
 * Booth done screen: after a transfer, photograph the slip and it goes to the Discord slip room with the bill number and amount.
 * Never required - "ขายต่อ" stays right below. Shown only for bills with a transfer, and only when the slip room is set up (asked after the page opens).
 * A sale saved offline is found on the server by its submission id, never by its ticket number (those repeat from day to day).
 */
export function BoothSlip({ boothId, orderId, submissionId, queueLabel }: { boothId: string; orderId: string; submissionId?: string; queueLabel: string }) {
  const input = useRef<HTMLInputElement>(null);
  const enabled = useSlipReady("/event/slip");
  const { view, pick, retry, head, sub, tone, again } = useSlip(orderId || submissionId || `t:${boothId}:${queueLabel}`, "/event/slip", orderId ? { orderId } : { boothId, submissionId }, queueLabel);
  if (!enabled) return null;
  const busy = view === "preparing" || view === "sending";
  const box = tone === "ok" ? "bg-herb-wash shadow-[inset_0_0_0_1.5px_var(--color-herb)]" : tone === "bad" ? "bg-chili-wash shadow-[inset_0_0_0_1.5px_var(--color-chili)]" : "bg-slip shadow-[inset_0_0_0_1.5px_var(--color-edge)]";
  return (
    <div className={`no-print my-2.5 flex items-center gap-3 rounded-2xl py-2 pl-3.5 pr-2 ${box}`}>
      {tone === "ok" && <IconCheck width={22} height={22} className="shrink-0 text-herb" />}
      {tone === "bad" && <IconWarn width={22} height={22} className="shrink-0 text-chili-deep" />}
      <div className="min-w-0 flex-1">
        <p className={`text-[0.9375rem] font-medium leading-[1.35] ${tone === "bad" ? "text-chili-deep" : ""}`}>{head ?? "สลิป"}</p>
        <p role="status" aria-live="polite" className={`text-[0.8125rem] leading-[1.4] ${tone === "bad" ? "text-chili-deep" : "text-ink-soft"}`}>{sub}</p>
      </div>
      <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      {again
        ? <button type="button" className="btn h-12 !min-h-12 shrink-0 whitespace-nowrap" onClick={retry}>ส่งอีกครั้ง</button>
        : <button type="button" className="btn h-12 !min-h-12 shrink-0 gap-1.5 whitespace-nowrap" disabled={busy} onClick={() => input.current?.click()}><IconCamera width={20} height={20} aria-hidden="true" />{busy ? "กำลังส่ง…" : view === "idle" ? "ถ่ายสลิป" : "ถ่ายใหม่"}</button>}
    </div>
  );
}
