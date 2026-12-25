"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { retrySlip, slipStatus, slipVersion, submitSlip, subscribeSlips, type SlipReason, type SlipRef } from "./slipOutbox";
import { shrinkImage } from "./slipImage";

export type SlipView = "idle" | "preparing" | "sending" | "sent" | "waiting" | "failed";
/** how the box looks: neutral (idle, busy, waiting for the bill), good (sent), bad (needs attention) */
export type SlipTone = "plain" | "ok" | "bad";

/** Is the slip room set up? Asked after the page opens (never inside it), remembered for the session. */
const ready = new Map<string, boolean>();
export function useSlipReady(url: string): boolean {
  const [v, setV] = useState(ready.get(url) ?? false);
  useEffect(() => {
    if (ready.has(url)) return;
    let live = true;
    fetch(url).then((r) => (r.ok ? r.json() : { ready: false })).then((j: { ready?: boolean }) => { ready.set(url, !!j.ready); if (live) setV(!!j.ready); }).catch(() => { /* try again next time the screen opens */ });
    return () => { live = false; };
  }, [url]);
  return v;
}

/** One bill's slip photo: pick (camera), send, state. The photo lives in memory only (see slipOutbox). */
export function useSlip(key: string, url: string, ref: SlipRef, label: string) {
  useSyncExternalStore(subscribeSlips, slipVersion, slipVersion);
  const [preparing, setPreparing] = useState(false);
  const [bad, setBad] = useState(false);
  const st = slipStatus(key);
  const view: SlipView = preparing ? "preparing" : bad ? "failed" : st ? st.status : "idle";
  const reason: SlipReason | undefined = bad ? "photo" : st?.reason;
  const refKey = JSON.stringify(ref);
  const pick = useCallback(async (file: File | null | undefined) => {
    if (!file) return;
    setBad(false); setPreparing(true);
    try { submitSlip(key, url, await shrinkImage(file), JSON.parse(refKey) as SlipRef, label); } catch { setBad(true); } finally { setPreparing(false); }
  }, [key, url, refKey, label]);
  return { view, reason, pick, retry: () => retrySlip(key), ...slipText(view, reason) };
}

/** What to tell the cashier: a bold line (or none), a small line, how the box looks, and whether "send again" (same photo) or "new photo" is the button. */
export function slipText(view: SlipView, reason?: SlipReason): { head: string | null; sub: string; tone: SlipTone; again: boolean } {
  switch (view) {
    case "preparing": case "sending": return { head: null, sub: "กำลังส่งสลิป…", tone: "plain", again: false };
    case "sent": return { head: "ส่งสลิปแล้ว", sub: "อยู่ในห้องสลิป", tone: "ok", again: false };
    case "waiting":
      return reason === "bill_not_synced"
        ? { head: "รอบิลเข้าระบบ", sub: "จะส่งสลิปให้เอง ไม่ต้องรอ", tone: "plain", again: false }
        : { head: "ยังส่งไม่ได้", sub: "เน็ตหลุด จะส่งให้เองเมื่อมีเน็ต", tone: "bad", again: true };
    case "failed":
      switch (reason) {
        case "login": return { head: "ล็อกอินหมดอายุ", sub: "เข้าสู่ระบบใหม่ แล้วถ่ายอีกครั้ง", tone: "bad", again: false };
        case "not_set": return { head: "ยังไม่ได้ตั้งห้องสลิป", sub: "ให้เจ้าของกดตั้งห้อง Discord", tone: "bad", again: false };
        case "not_transfer": return { head: "บิลนี้ไม่มีเงินโอน", sub: "ส่งสลิปไม่ได้", tone: "bad", again: false };
        case "photo": return { head: "รูปนี้ใช้ไม่ได้", sub: "ถ่ายใหม่อีกครั้ง", tone: "bad", again: false };
        case "discord": return { head: "Discord ใช้ไม่ได้ตอนนี้", sub: "ลองส่งอีกครั้ง", tone: "bad", again: true };
        case "unsure": return { head: "Discord ตอบช้า", sub: "ดูในห้องสลิปก่อนว่ารูปถึงไหม แล้วค่อยกดส่งอีกครั้ง", tone: "bad", again: true };
        case "gave_up": return { head: "ส่งไม่สำเร็จหลายครั้ง", sub: "กดส่งอีกครั้ง", tone: "bad", again: true };
        default: return { head: "ส่งสลิปไม่ได้", sub: "ลองอีกครั้ง", tone: "bad", again: true };
      }
    default: return { head: null, sub: "ไม่ถ่ายก็ขายต่อได้", tone: "plain", again: false };
  }
}
