"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { IconSound, IconSoundOff, StatusMark } from "@/components/icons";
import { OnlineBanner } from "@/components/OnlineBanner";
import { useToast } from "@/components/Toast";
import { ageMinutes, ageText } from "@/lib/time";
import { useLive } from "@/lib/useLive";
import { useNow } from "@/lib/useNow";
import type { KitchenData, KitchenItem } from "@/server/live";
import { stepItemAction } from "../pos/actions";

type Initial = KitchenData & { v: string };
const LATE_AFTER_MIN = 15;

/** Two short tones; WebAudio so there is no file to load on a bad connection. */
function chime() {
  try {
    const ctx = new AudioContext();
    [660, 880].forEach((freq, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.16);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.16 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.16 + 0.15);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.16);
      o.stop(ctx.currentTime + i * 0.16 + 0.16);
    });
    setTimeout(() => ctx.close(), 800);
  } catch {
    /* no audio available - the visual cue is enough */
  }
}

export function KitchenBoard({ initial }: { initial: Initial }) {
  const { data, stale, refresh } = useLive<Initial>("/api/live/kitchen", initial, 3000);
  const now = useNow();
  const toast = useToast();
  const [sound, setSound] = useState(false);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [, start] = useTransition();
  const seen = useRef(new Set(initial.items.map((i) => i.id)));

  // Keep the screen awake while this page is open (supported browsers only).
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const grab = async () => { try { lock = (await navigator.wakeLock?.request("screen")) ?? null; } catch { /* denied */ } };
    void grab();
    const again = () => { if (document.visibilityState === "visible") void grab(); };
    document.addEventListener("visibilitychange", again);
    return () => { document.removeEventListener("visibilitychange", again); void lock?.release(); };
  }, []);

  // Announce genuinely new tickets (not the ones already on screen when we opened).
  useEffect(() => {
    const fresh = data.items.filter((i) => !seen.current.has(i.id));
    fresh.forEach((i) => seen.current.add(i.id));
    if (fresh.length > 0 && sound) chime();
  }, [data.items, sound]);

  const groups = useMemo(() => {
    const m = new Map<string, { orderId: string; no: number; title: string; items: KitchenItem[] }>();
    for (const it of data.items) {
      const g = m.get(it.orderId) ?? { orderId: it.orderId, no: it.orderNo, title: it.tableName ?? "กลับบ้าน", items: [] };
      g.items.push(it);
      m.set(it.orderId, g);
    }
    return [...m.values()];
  }, [data.items]);

  const waiting = data.items.filter((i) => i.status === "PENDING").length;
  const cooking = data.items.filter((i) => i.status === "PREPARING").length;

  function advance(it: KitchenItem) {
    if (busy.has(it.id)) return;
    setBusy((s) => new Set(s).add(it.id));
    start(async () => {
      const r = await stepItemAction(it.id, it.status, "forward");
      if (!r.ok) toast(r.error, "error");
      await refresh();
      setBusy((s) => { const n = new Set(s); n.delete(it.id); return n; });
    });
  }

  return (
    <>
      <OnlineBanner stale={stale} />
      <header className="flex items-center gap-4 px-4 pt-4 md:px-6 md:pt-6">
        <h1 className="text-2xl md:text-3xl">ครัว</h1>
        <p className="num mr-auto text-ink-soft">
          รอทำ <b className="display text-xl text-ink">{waiting}</b> · กำลังทำ <b className="display text-xl text-ink">{cooking}</b>
        </p>
        <button className={`btn btn-sm ${sound ? "btn-ink" : ""}`} onClick={() => { setSound((s) => !s); if (!sound) chime(); }} aria-pressed={sound}>
          {sound ? <IconSound width={18} height={18} /> : <IconSoundOff width={18} height={18} />} เสียงเตือน {sound ? "เปิด" : "ปิด"}
        </button>
      </header>

      <main className="px-4 py-6 md:px-6">
        {groups.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-bd px-6 py-16 text-center">
            <p className="display text-xl">ไม่มีออเดอร์ค้างในครัว</p>
            <p className="mt-1 text-ink-faint">ออเดอร์ใหม่จะขึ้นที่นี่เอง ไม่ต้องรีเฟรช</p>
          </div>
        ) : (
          <div className="grid items-start gap-x-4 gap-y-8 pt-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,19rem),1fr))]">
            {groups.map((g) => {
              const oldest = Math.max(...g.items.map((i) => ageMinutes(i.createdAt, now)));
              const late = oldest >= LATE_AFTER_MIN;
              return (
                <article key={g.orderId} className={`ticket overflow-hidden ${late ? "ticket-urgent" : ""}`} aria-label={`ออเดอร์ ${g.title}`}>
                  <header className={`flex items-baseline justify-between gap-2 border-b-2 px-4 py-3 text-white ${late ? "border-chili bg-chili" : "border-bd bg-[#10151b]"}`}>
                    <h2 className="display truncate text-[1.7rem] font-bold leading-none">{g.title}</h2>
                    <p className="num display font-semibold">{oldest < 1 ? "เพิ่งสั่ง" : ageText(oldest)}{late ? " · ช้าแล้ว" : ""}</p>
                  </header>
                  <ul className="divide-y-2 divide-dashed divide-line px-2 py-1">
                    {g.items.map((it) => (
                      <li key={it.id}>
                        <button
                          type="button"
                          onClick={() => advance(it)}
                          disabled={busy.has(it.id)}
                          className="flex min-h-[4.5rem] w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-paper-deep disabled:opacity-60"
                          aria-label={`${it.qty} ${it.name} ${it.status === "PENDING" ? "รอทำ แตะเพื่อเริ่มทำ" : "กำลังทำ แตะเมื่อเสร็จ"}`}
                        >
                          <StatusMark status={it.status} size={28} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-xl font-semibold leading-snug"><span className="num display">{it.qty}×</span> {it.name}</span>
                            {it.note && <span className="block font-bold text-chili-deep">{it.note}</span>}
                          </span>
                          <span className={`btn btn-sm pointer-events-none shrink-0 ${it.status === "PENDING" ? "" : "btn-ink"}`}>
                            {it.status === "PENDING" ? "เริ่มทำ" : "เสร็จแล้ว"}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </>
  );
}
