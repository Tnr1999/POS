"use client";

import { useEffect, useState } from "react";
import { pushSupport, urlBase64ToBytes, type PushSupport } from "@/lib/push";
import { removePushAction, savePushAction } from "./actions";

const ACTIVE_KEY = "pos-push-active";
const sameKey = (have: ArrayBuffer | null, publicKey: string) => {
  if (!have) return false;
  const a = new Uint8Array(have), b = urlBase64ToBytes(publicKey);
  return a.length === b.length && a.every((v, i) => v === b[i]);
};

/**
 * "แจ้งเตือนมือถือ": this device is told about new orders for the station on screen even when the screen is off or the page is closed.
 * Per device, can be turned off. iPhone only does this from the Home Screen app, so it says how.
 */
export function PushToggle({ publicKey, station, toast, small = false }: { small?: boolean; publicKey: string | null; station: "KITCHEN" | "BAR" | "SERVE"; toast: (msg: string, kind?: "ok" | "error") => void }) {
  const [state, setState] = useState<"loading" | PushSupport | "off" | "on" | "denied">("loading");
  const [busy, setBusy] = useState(false);

  // "On" means: this phone is subscribed WITH THE CURRENT KEY and listens for the list this page is about. What it listens for is remembered
  // here (ACTIVE_KEY) and only changes when the button is pressed - opening another page never moves the phone.
  useEffect(() => {
    let live = true;
    void (async () => {
      const sup = pushSupport({ ua: navigator.userAgent, standalone: window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true, hasPush: "serviceWorker" in navigator && "PushManager" in window && "Notification" in window });
      let next: typeof state = sup;
      if (sup === "ok") {
        if (Notification.permission === "denied") next = "denied";
        else {
          try {
            const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
            let active: string | null = null; try { active = localStorage.getItem(ACTIVE_KEY); } catch { /* private mode */ }
            next = sub && publicKey && sameKey(sub.options.applicationServerKey, publicKey) && active === station ? "on" : "off";
          } catch { next = "off"; }
        }
      }
      if (live) setState(next);
    })();
    return () => { live = false; };
  }, [station, publicKey]);

  if (!publicKey || state === "loading" || state === "unsupported") return null;

  const turnOn = async () => {
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState("denied"); return; }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (sub && !sameKey(sub.options.applicationServerKey, publicKey)) { await sub.unsubscribe(); sub = null; } // made with another key: start over
      sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(publicKey) as BufferSource });
      const r = await savePushAction(sub.toJSON(), station);
      if (!r.ok) throw new Error("save");
      try { localStorage.setItem(ACTIVE_KEY, station); } catch { /* private mode */ }
      setState("on"); toast(station === "SERVE" ? "เปิดแล้ว: จะแจ้งเมื่ออาหารเสร็จ" : `เปิดแล้ว: จะแจ้งเมื่อมีออเดอร์ของ${station === "BAR" ? "บาร์" : "ครัว"}`, "ok");
    } catch { toast("เปิดแจ้งเตือนไม่สำเร็จ ลองใหม่อีกครั้ง", "error"); } finally { setBusy(false); }
  };
  const turnOff = async () => {
    setBusy(true);
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (sub) { await removePushAction(sub.endpoint); await sub.unsubscribe(); }
      try { localStorage.removeItem(ACTIVE_KEY); } catch { /* private mode */ }
      setState("off"); toast("ปิดแจ้งเตือนแล้ว", "ok");
    } catch { toast("ปิดไม่สำเร็จ ลองใหม่อีกครั้ง", "error"); } finally { setBusy(false); }
  };

  const help = () => toast(state === "need-home-screen"
    ? "iPhone ต้องเพิ่ม POS ลงหน้าจอโฮมก่อน: กดปุ่มแชร์ใน Safari → เพิ่มลงในหน้าจอโฮม → เปิดจากไอคอนนั้น แล้วกดปุ่มนี้อีกครั้ง"
    : "เบราว์เซอร์ปิดการแจ้งเตือนไว้ เปิดได้ที่การตั้งค่าของเครื่อง (ตั้งค่า → การแจ้งเตือน → POS) แล้วกดปุ่มนี้อีกครั้ง", "error");
  return (
    <button className={`btn ${small ? "btn-sm" : ""} shrink-0 ${state === "on" ? "btn-brand" : ""}`} disabled={busy} aria-pressed={state === "on"}
      onClick={() => (state === "need-home-screen" || state === "denied" ? help() : state === "on" ? void turnOff() : void turnOn())}>
      <span className="max-sm:hidden">แจ้งเตือนมือถือ {state === "on" ? "เปิด" : "ปิด"}</span><span className="sm:hidden">แจ้งเตือน {state === "on" ? "เปิด" : "ปิด"}</span>
    </button>
  );
}
