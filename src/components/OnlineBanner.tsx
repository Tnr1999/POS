"use client";

import { useSyncExternalStore } from "react";
import { IconWifiOff } from "./icons";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); };
}

export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

/** Says plainly when we can't reach the server, so nobody wonders why a tap "did nothing". */
export function OnlineBanner({ stale }: { stale?: boolean }) {
  const online = useOnline();
  if (online && !stale) return null;
  return (
    <div role="status" className="no-print flex items-center gap-2 border-b-[1.5px] border-mustard bg-mustard-wash px-4 py-2 text-sm font-bold text-ink">
      <IconWifiOff width={18} height={18} />
      {online ? "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ชั่วคราว ข้อมูลอาจไม่ใช่ล่าสุด กำลังลองใหม่…" : "ไม่มีสัญญาณอินเทอร์เน็ต — ข้อมูลที่เห็นอาจไม่ใช่ล่าสุด"}
    </div>
  );
}
