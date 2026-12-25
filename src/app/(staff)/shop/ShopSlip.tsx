"use client";

import { useRef } from "react";
import { useSlip, useSlipReady } from "@/lib/useSlip";
import { IconCamera, IconCheck, IconWarn } from "@/components/icons";

/** Restaurant "ปิดบิลเรียบร้อย" screen: photograph the transfer slip and it goes to the Discord slip room with the bill number and amount. Optional. */
export function ShopSlip({ orderId, label }: { orderId: string; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  const enabled = useSlipReady("/shop/slip");
  const { view, pick, retry, head, sub, tone, again } = useSlip(orderId, "/shop/slip", { orderId }, label);
  if (!enabled) return null;
  const busy = view === "preparing" || view === "sending";
  const color = tone === "ok" ? "text-herb" : tone === "bad" ? "text-chili-deep" : "text-ink-soft";
  return (
    <div className="flex flex-col gap-2 pb-2.5 text-center">
      <p role="status" aria-live="polite" className={`flex items-center justify-center gap-1.5 text-sm font-semibold leading-normal ${color}`}>
        {tone === "ok" && <IconCheck width={16} height={16} />}{tone === "bad" && <IconWarn width={16} height={16} />}
        <span>{head ? `${head} · ${sub}` : sub}</span>
      </p>
      <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="flex gap-2.5">
        {again
          ? <button type="button" className="btn h-14 !min-h-14 flex-1 whitespace-nowrap rounded-2xl !bg-slip !text-accent shadow-[inset_0_0_0_1.5px_var(--color-accent)]" onClick={retry}>ส่งอีกครั้ง</button>
          : <button type="button" className="btn h-14 !min-h-14 flex-1 gap-2 whitespace-nowrap rounded-2xl !bg-slip !text-accent shadow-[inset_0_0_0_1.5px_var(--color-accent)]" disabled={busy} onClick={() => input.current?.click()}><IconCamera width={20} height={20} aria-hidden="true" />{busy ? "กำลังส่ง…" : view === "idle" ? "ถ่ายสลิป" : "ถ่ายใหม่"}</button>}
      </div>
    </div>
  );
}
