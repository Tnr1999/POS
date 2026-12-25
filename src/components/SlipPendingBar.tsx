"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { dismissSlip, pendingSlips, retrySlip, retryAllSlips, slipNames, slipVersion, subscribeSlips, type PendingSlip, type SlipSide } from "@/lib/slipOutbox";
import { slipText } from "@/lib/useSlip";
import { IconWarn } from "./icons";

/**
 * A slim bar for the sell screens: slips that did not go through (or are taking more than a few seconds), kept in the app's memory only,
 * so it also says not to close the app. Each one can be sent again or given up ("ไม่ต้องส่งแล้ว": bill cancelled, photo unusable, already arrived).
 * `side` keeps the restaurant's slips off the booth and the other way round. Shows nothing when there is nothing to say.
 */
export function SlipPendingBar({ side }: { side: SlipSide }) {
  const version = useSyncExternalStore(subscribeSlips, slipVersion, () => 0);
  const [now, setNow] = useState(() => Date.now());
  // a slip that is only slow (not failed) shows after a few seconds: look again each second while there is one
  const slow = pendingSlips(side, Number.MAX_SAFE_INTEGER).length > 0;
  useEffect(() => {
    if (!slow) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [slow, version]);
  const slips: PendingSlip[] = pendingSlips(side, now);
  if (slips.length === 0) return null;
  return (
    <div role="status" aria-live="polite" className="no-print border-b border-chili bg-chili-wash px-4 py-2 text-sm text-chili-deep">
      <div className="flex items-center gap-3">
        <IconWarn width={20} height={20} className="shrink-0" />
        <p className="min-w-0 flex-1 leading-snug"><b className="font-semibold">สลิปค้าง {slips.length} ใบ · {slipNames(slips.map((s) => s.label))}</b><span className="block text-[0.8125rem]">อย่าปิดแอปจนกว่าจะส่งครบ</span></p>
        {slips.length > 1 && slips.some((s) => s.canRetry) && <button type="button" className="btn h-11 !min-h-11 shrink-0 whitespace-nowrap" onClick={retryAllSlips}>ส่งอีกครั้ง</button>}
      </div>
      <ul className="mt-1.5 max-h-40 divide-y divide-chili/30 overflow-y-auto">
        {slips.map((s) => {
          const t = slipText(s.status === "sending" ? "sending" : s.status, s.reason);
          return (
            <li key={s.key} className="flex items-center gap-2 py-1.5">
              <span className="min-w-0 flex-1 leading-snug"><b className="num font-semibold">{s.label}</b> <span className="text-[0.8125rem]">{t.head ?? t.sub}</span></span>
              {s.canRetry && slips.length === 1 && <button type="button" className="btn h-11 !min-h-11 shrink-0 whitespace-nowrap" onClick={() => retrySlip(s.key)}>ส่งอีกครั้ง</button>}
              <button type="button" className="btn h-11 !min-h-11 shrink-0 whitespace-nowrap" onClick={() => dismissSlip(s.key)}>ไม่ต้องส่งแล้ว</button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
