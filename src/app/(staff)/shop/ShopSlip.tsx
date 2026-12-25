"use client";

import { useRef } from "react";
import { slipMessage, useSlip } from "@/lib/useSlip";
import { IconCamera, IconCheck, IconWarn } from "@/components/icons";

/** Restaurant "ปิดบิลเรียบร้อย" screen: photograph the transfer slip and it goes to the Discord slip room with the bill number and amount. Optional. */
export function ShopSlip({ orderId, enabled }: { orderId: string; enabled: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const { view, reason, pick, retry } = useSlip(orderId, "/shop/slip", () => ({ orderId }));
  if (!enabled) return null;
  const busy = view === "preparing" || view === "sending";
  return (
    <div className="mx-auto flex w-full max-w-[26.25rem] flex-col gap-1.5 px-4 pb-2.5 text-center max-lg:fixed max-lg:inset-x-0 max-lg:bottom-[calc(5rem+max(1.25rem,env(safe-area-inset-bottom)))] max-lg:max-w-none">
      <p role="status" aria-live="polite" className={`flex items-center justify-center gap-1.5 text-sm font-semibold ${view === "failed" || view === "waiting" ? "text-chili-deep" : view === "sent" ? "text-herb" : "text-ink-soft"}`}>{view === "sent" && <IconCheck width={16} height={16} />}{(view === "failed" || view === "waiting") && <IconWarn width={16} height={16} />}{slipMessage(view, reason)}</p>
      <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="flex gap-2.5">
        <button type="button" className="btn btn-lg h-14 flex-1 gap-2 whitespace-nowrap rounded-2xl" disabled={busy} onClick={() => input.current?.click()}><IconCamera width={20} height={20} aria-hidden="true" />{busy ? "กำลังส่ง…" : view === "sent" ? "ถ่ายใหม่" : "ถ่ายสลิป"}</button>
        {view === "waiting" && <button type="button" className="btn btn-lg h-14 whitespace-nowrap rounded-2xl" onClick={retry}>ส่งอีกครั้ง</button>}
      </div>
    </div>
  );
}
