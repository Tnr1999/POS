"use client";

import { PageHeader } from "@/components/PageHeader";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { IconCheck, IconSound, IconSoundOff, STATION_TEXT, StatusMark } from "@/components/icons";
import { OnlineBanner } from "@/components/OnlineBanner";
import { Badge, EmptyState, PageContainer } from "@/components/ui";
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
  type Lane = "PENDING" | "PREPARING";
  const [lane, setLane] = useState<Lane>("PENDING");
  const [station, setStation] = useState<"ALL" | "KITCHEN" | "BAR">("ALL");
  const mine = useMemo(() => data.items.filter((i) => i.status !== "READY" && (station === "ALL" || i.station === station)), [data.items, station]);
  /** Tickets per lane: the same order can appear in both lanes when some of its items are already cooking. */
  const lanes = useMemo(() => {
    const build = (status: string) => {
      const m = new Map<string, { orderId: string; no: number; title: string; items: KitchenItem[] }>();
      for (const it of mine.filter((x) => x.status === status)) {
        const g = m.get(it.orderId) ?? { orderId: it.orderId, no: it.orderNo, title: it.tableName ?? "กลับบ้าน", items: [] };
        g.items.push(it);
        m.set(it.orderId, g);
      }
      return [...m.values()];
    };
    return { PENDING: build("PENDING"), PREPARING: build("PREPARING") };
  }, [mine]);

  const waiting = mine.filter((i) => i.status === "PENDING").length;
  const cooking = mine.filter((i) => i.status === "PREPARING").length;
  const LANES = [["PENDING", "รอทำ", "warn", waiting], ["PREPARING", "กำลังทำ", "info", cooking]] as const;
  const NEXT = { PENDING: "เริ่มทำ", PREPARING: "ทำเสร็จ" } as const;
  const HINT = { PENDING: "รอทำ แตะเพื่อเริ่มทำ", PREPARING: "กำลังทำ แตะเมื่อทำเสร็จ" } as const;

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
      <PageContainer width="tool" className="min-[1280px]:flex min-[1280px]:h-dvh min-[1280px]:flex-col">
        <PageHeader
          title="ครัว"
          actions={
            <button className={`btn btn-sm ${sound ? "btn-brand" : ""}`} onClick={() => { setSound((s) => !s); if (!sound) chime(); }} aria-pressed={sound} aria-label={`เสียงเตือน ${sound ? "เปิด" : "ปิด"}`}>
              {sound ? <IconSound width={20} height={20} /> : <IconSoundOff width={20} height={20} />}
              <span className="max-sm:hidden">เสียงเตือน {sound ? "เปิด" : "ปิด"}</span>
            </button>
          }
        />
        <div className="seg mb-3 w-full sm:w-auto" role="group" aria-label="สถานี">
          {([["ALL", "ทั้งหมด"], ["KITCHEN", STATION_TEXT.KITCHEN], ["BAR", STATION_TEXT.BAR]] as const).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={station === k} onClick={() => setStation(k)} className="flex-1 justify-center whitespace-nowrap px-2 sm:flex-none sm:px-4">{label}</button>
          ))}
        </div>

        {data.items.filter((i) => i.status !== "READY").length === 0 ? (
          <EmptyState icon={<IconCheck />} title="ไม่มีออเดอร์ค้างในครัว" hint="ออเดอร์ใหม่จะขึ้นที่นี่เอง ไม่ต้องรีเฟรช" />
        ) : (
          <>
            <div className="mb-4 min-[1280px]:hidden"><div className="tabs" role="tablist" aria-label="สถานะ">
              {LANES.map(([k, label, , n]) => (
                <button key={k} role="tab" aria-selected={lane === k} onClick={() => setLane(k)} className="!px-2">{label} <span className="num">{n}</span></button>
              ))}
            </div></div>
            <div className="grid items-start gap-6 min-[1280px]:min-h-0 min-[1280px]:flex-1 min-[1280px]:grid-cols-2 min-[1280px]:grid-rows-1 min-[1280px]:items-stretch">
              {LANES.map(([k, label, tone, , list = lanes[k]]) => (
                <section key={k} aria-label={label} className={`${lane === k ? "" : "hidden"} min-[1280px]:flex min-[1280px]:min-h-0 min-[1280px]:flex-col`}>
                  <h2 className={`mb-3 hidden shrink-0 items-center gap-2 border-b-2 pb-2 text-lg min-[1280px]:flex ${k === "PENDING" ? "border-brand" : "border-line-strong"}`}>{label} <Badge tone={tone} className="num">{list.length} บิล</Badge></h2>
                  <div className="min-[1280px]:min-h-0 min-[1280px]:flex-1 min-[1280px]:overflow-y-auto min-[1280px]:pr-1">
                  {list.length === 0 ? (
                    <p className="empty">ไม่มีรายการ{label}</p>
                  ) : (
                    <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,18.75rem),1fr))]">
                      {list.map((g) => {
                        const oldest = Math.max(...g.items.map((i) => ageMinutes(i.createdAt, now)));
                        const late = oldest >= LATE_AFTER_MIN;
                        return (
                          <article key={g.orderId} className={`ticket overflow-hidden ${late ? "ticket-urgent" : ""}`} aria-label={`ออเดอร์ ${g.title}`}>
                            <header className="flex items-center justify-between gap-2 px-4 pt-4">
                              <h2 className="display truncate text-2xl leading-[1.45]">{g.title}</h2>
                              <span className="flex shrink-0 items-center gap-1.5">{late && <Badge tone="danger">ช้าแล้ว</Badge>}<span className="num text-sm text-ink-soft">{oldest < 1 ? "เพิ่งสั่ง" : ageText(oldest)}</span></span>
                            </header>
                            <ul className="mt-2 divide-y divide-line px-2 pb-1">
                              {g.items.map((it) => (
                                <li key={it.id}>
                                  <button
                                    type="button"
                                    onClick={() => advance(it)}
                                    disabled={busy.has(it.id)}
                                    className="flex min-h-[5rem] w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-paper-deep active:bg-paper-deep disabled:opacity-60"
                                    aria-label={`${it.qty} ${it.name} ${HINT[k]}`}
                                  >
                                    <StatusMark status={it.status} size={28} />
                                    <span className="min-w-0 flex-1">
                                      <span className="block text-xl font-semibold leading-snug [overflow-wrap:anywhere]"><span className="num display">{it.qty}×</span> {it.name}</span>
                                      {it.note && <span className="block font-bold text-chili-deep">{it.note}</span>}
                                      {station === "ALL" && <span className="text-sm text-ink-soft">{STATION_TEXT[it.station]}</span>}
                                    </span>
                                    <span className={`btn pointer-events-none shrink-0 !min-h-12 px-4 ${k === "PREPARING" ? "btn-brand" : ""}`}>
                                      {NEXT[k]}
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
                  </div>
                </section>
              ))}
            </div>
          </>
        )}
      </PageContainer>
    </>
  );
}
