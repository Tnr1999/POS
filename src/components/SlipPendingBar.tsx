"use client";

import { useSyncExternalStore } from "react";
import { pendingSlips, retryAllSlips, slipVersion, subscribeSlips } from "@/lib/slipOutbox";
import { IconWarn } from "./icons";

let lastVersion = -1;
let lastList: ReturnType<typeof pendingSlips> = [];
const list = () => { const v = slipVersion(); if (v !== lastVersion) { lastVersion = v; lastList = pendingSlips(); } return lastList; };

/**
 * A slim bar for the sell screens: slips that have not reached Discord yet (no signal, bill not synced, Discord slow ...). They are kept in
 * the app's memory only, so the bar also says not to close the app. Shows nothing when everything is delivered.
 */
export function SlipPendingBar() {
  const slips = useSyncExternalStore(subscribeSlips, list, () => []);
  if (slips.length === 0) return null;
  const names = slips.map((s) => s.label).join(", ");
  return (
    <div role="status" aria-live="polite" className="no-print flex items-center gap-3 border-b border-chili bg-chili-wash px-4 py-2 text-sm text-chili-deep">
      <IconWarn width={20} height={20} className="shrink-0" />
      <p className="min-w-0 flex-1 leading-snug"><b className="font-semibold">สลิปค้าง {slips.length} ใบ · {names}</b><span className="block text-[0.8125rem]">อย่าปิดแอปจนกว่าจะส่งครบ</span></p>
      {slips.some((s) => s.canRetry) && <button type="button" className="btn h-11 !min-h-11 shrink-0 whitespace-nowrap" onClick={retryAllSlips}>ส่งอีกครั้ง</button>}
    </div>
  );
}
