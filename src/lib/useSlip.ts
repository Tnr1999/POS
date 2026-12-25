"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { retrySlip, slipStatus, slipVersion, submitSlip, subscribeSlips, type SlipRef } from "./slipOutbox";
import { shrinkImage } from "./slipImage";

export type SlipView = "idle" | "preparing" | "sending" | "sent" | "waiting" | "failed";

/** One bill's slip photo: pick (camera), send, state. The photo lives in memory only (see slipOutbox). */
export function useSlip(key: string, url: string, ref: () => SlipRef | null) {
  useSyncExternalStore(subscribeSlips, slipVersion, slipVersion);
  const [preparing, setPreparing] = useState(false);
  const [bad, setBad] = useState(false);
  const st = slipStatus(key);
  const view: SlipView = preparing ? "preparing" : bad ? "failed" : st ? st.status : "idle";
  const pick = useCallback(async (file: File | null | undefined) => {
    if (!file) return;
    setBad(false); setPreparing(true);
    try { submitSlip(key, url, await shrinkImage(file), ref); } catch { setBad(true); } finally { setPreparing(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ref` only reads values that never change for one bill
  }, [key, url]);
  return { view, reason: bad ? "photo" : st?.reason, pick, retry: () => retrySlip(key) };
}

/** What to tell the cashier. */
export function slipMessage(view: SlipView, reason?: string): string {
  switch (view) {
    case "preparing": case "sending": return "กำลังส่งสลิป…";
    case "sent": return "ส่งสลิปแล้ว · อยู่ในห้องสลิป";
    case "waiting": return reason === "bill_not_synced" ? "รอบิลเข้าระบบก่อน แล้วจะส่งสลิปให้เอง" : "ยังส่งไม่ได้ · เน็ตหลุด จะส่งให้เองเมื่อมีเน็ต";
    case "failed": return reason === "not_set" ? "ยังไม่ได้ตั้งห้องสลิปใน Discord" : reason === "photo" ? "รูปนี้ใช้ไม่ได้ ถ่ายใหม่อีกครั้ง" : "ส่งสลิปไม่ได้ ลองอีกครั้ง";
    default: return "ไม่ถ่ายก็ขายต่อได้";
  }
}
