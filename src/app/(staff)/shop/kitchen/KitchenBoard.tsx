"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { IconCheck, IconSound, IconSoundOff, STATION_TEXT } from "@/components/icons";
import { OnlineBanner } from "@/components/OnlineBanner";
import { EmptyState, PageContainer } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { ageMinutes, ageText } from "@/lib/time";
import { useLive } from "@/lib/useLive";
import { useNow } from "@/lib/useNow";
import type { KitchenData, KitchenItem } from "@/server/live";
import { stepItemAction } from "../actions";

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

  // The kitchen's job ends at "ทำเสร็จ": finished dishes leave this screen and wait on the waiter's page (บิล/โต๊ะ).
  const [station, setStation] = useState<"ALL" | "KITCHEN" | "BAR">("ALL");
  const mine = useMemo(() => data.items.filter((i) => i.status !== "READY" && (station === "ALL" || i.station === station)), [data.items, station]);
  /** One ticket per order, oldest dish first; each dish has one done button. */
  const tickets = useMemo(() => {
    const m = new Map<string, { orderId: string; title: string; items: KitchenItem[] }>();
    for (const it of mine) {
      const g = m.get(it.orderId) ?? { orderId: it.orderId, title: it.tableName ?? "กลับบ้าน", items: [] };
      g.items.push(it);
      m.set(it.orderId, g);
    }
    const at = (g: { items: KitchenItem[] }) => Math.min(...g.items.map((i) => new Date(i.createdAt).getTime()));
    return [...m.values()].sort((a, b) => at(a) - at(b));
  }, [mine]);
  const total = data.items.filter((i) => i.status !== "READY").length;

  function advance(it: KitchenItem) {
    if (busy.has(it.id)) return;
    setBusy((s) => new Set(s).add(it.id));
    start(async () => {
      // One tap = done. The server still steps one stage at a time, so a fresh dish is stepped twice (PENDING > PREPARING > READY).
      let r = await stepItemAction(it.id, it.status, "forward");
      const fresh = it.status === "PENDING";
      if (r.ok && fresh) r = await stepItemAction(it.id, "PREPARING", "forward");
      if (!r.ok) toast(r.error, "error");
      else {
        const undo = async () => {
          await stepItemAction(it.id, "READY", "back");
          if (fresh) await stepItemAction(it.id, "PREPARING", "back");
          await refresh();
        };
        toast(`${it.name} ${it.tableName ?? "กลับบ้าน"} เสร็จ`, "ok", { label: "ย้อน", run: () => { void undo(); } });
      }
      await refresh();
      setBusy((s) => { const n = new Set(s); n.delete(it.id); return n; });
    });
  }

  return (
    <>
      <OnlineBanner stale={stale} />
      <PageContainer width="tool">
        <header className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-2xl font-semibold md:text-3xl">ครัว</h1>
          {total > 0 && <span className="num grid h-6 min-w-6 place-items-center rounded-full bg-chili px-2 text-xs font-semibold text-white" aria-label={`ค้าง ${total} จาน`}>{total}</span>}
          <p className="hidden text-sm text-ink-faint lg:block">เรียงเก่าสุดก่อน แตะ เสร็จ แล้วจานส่งไปที่เด็กเสิร์ฟ</p>
          <span className="mr-auto" />
          <div className="hscroll flex gap-2 overflow-x-auto max-lg:order-3 max-lg:basis-full" role="group" aria-label="สถานี">
            {([["ALL", "ทั้งหมด"], ["KITCHEN", STATION_TEXT.KITCHEN], ["BAR", STATION_TEXT.BAR]] as const).map(([k, label]) => (
              <button key={k} type="button" className="chip" aria-pressed={station === k} onClick={() => setStation(k)}>{label}</button>
            ))}
          </div>
          <button className={`btn btn-sm max-lg:order-2 ${sound ? "btn-brand" : ""}`} onClick={() => { setSound((s) => !s); if (!sound) chime(); }} aria-pressed={sound} aria-label={`เสียงเตือน ${sound ? "เปิด" : "ปิด"}`}>
            {sound ? <IconSound width={20} height={20} /> : <IconSoundOff width={20} height={20} />}
            <span className="max-sm:hidden">เสียงเตือน {sound ? "เปิด" : "ปิด"}</span>
          </button>
        </header>

        {tickets.length === 0 ? (
          <EmptyState icon={<IconCheck />} title="ไม่มีออเดอร์ค้างในครัว" hint="ออเดอร์ใหม่จะขึ้นที่นี่เอง ไม่ต้องรีเฟรช" />
        ) : (
          <div className="grid items-start gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,17rem),1fr))]">
            {tickets.map((g) => {
              const oldest = Math.max(...g.items.map((i) => ageMinutes(i.createdAt, now)));
              const late = oldest >= LATE_AFTER_MIN;
              return (
                <article key={g.orderId} className={`rounded-2xl bg-slip p-3.5 shadow-[0_1px_3px_rgb(47_39_32/.14),0_2px_8px_-2px_rgb(47_39_32/.10)] ${late ? "ring-2 ring-chili" : ""}`} aria-label={`ออเดอร์ ${g.title}`}>
                  <header className="flex items-center gap-2">
                    <h2 className="min-w-0 flex-1 truncate text-[1.0625rem] font-semibold leading-[1.5]">{g.title}</h2>
                    <span className={`num text-sm ${late ? "font-semibold text-chili" : "text-ink-soft"}`}>{late && "ช้าแล้ว · "}{oldest < 1 ? "เพิ่งสั่ง" : ageText(oldest)}</span>
                  </header>
                  <ul className="mt-1">
                    {g.items.map((it) => (
                      <li key={it.id} className="flex min-h-[3.25rem] items-center gap-2.5 border-t border-line py-2 first:border-t-0">
                        <span className="num w-7 shrink-0 font-bold">{it.qty}×</span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold leading-[1.5] [overflow-wrap:anywhere]">{it.name}</span>
                          {it.note && <span className="mt-0.5 inline-block rounded-lg bg-mustard-wash px-2 text-[0.8125rem] font-semibold leading-[1.5] text-mustard">{it.note}</span>}
                          {station === "ALL" && <span className="block text-xs text-ink-faint">{STATION_TEXT[it.station]}{it.status === "PREPARING" ? " · กำลังทำ" : ""}</span>}
                          {station !== "ALL" && it.status === "PREPARING" && <span className="block text-xs text-ink-faint">กำลังทำ</span>}
                        </span>
                        <button
                          type="button"
                          onClick={() => advance(it)}
                          disabled={busy.has(it.id)}
                          aria-label={`${it.qty} ${it.name} แตะเมื่อทำเสร็จ`}
                          className="grid h-12 min-w-[5.25rem] shrink-0 place-items-center rounded-xl bg-brand px-3.5 font-semibold leading-[1.45] text-onbrand disabled:opacity-60"
                        >
                          เสร็จ
                        </button>
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        )}
      </PageContainer>
    </>
  );
}
