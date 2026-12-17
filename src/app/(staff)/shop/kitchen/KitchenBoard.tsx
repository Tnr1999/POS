"use client";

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

  type Lane = "PENDING" | "PREPARING" | "READY";
  const [lane, setLane] = useState<Lane>("PENDING");
  const [station, setStation] = useState<"ALL" | "KITCHEN" | "BAR">("ALL");
  const mine = useMemo(() => data.items.filter((i) => station === "ALL" || i.station === station), [data.items, station]);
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
    return { PENDING: build("PENDING"), PREPARING: build("PREPARING"), READY: build("READY") };
  }, [mine]);

  const waiting = mine.filter((i) => i.status === "PENDING").length;
  const cooking = mine.filter((i) => i.status === "PREPARING").length;
  const ready = mine.filter((i) => i.status === "READY").length;
  const LANES = [["PENDING", "รอทำ", "warn", waiting], ["PREPARING", "กำลังทำ", "info", cooking], ["READY", "รอเสิร์ฟ", "ok", ready]] as const;
  const NEXT = { PENDING: "เริ่มทำ", PREPARING: "ทำเสร็จ", READY: "เสิร์ฟแล้ว" } as const;
  const HINT = { PENDING: "รอทำ แตะเพื่อเริ่มทำ", PREPARING: "กำลังทำ แตะเมื่อทำเสร็จ", READY: "รอเสิร์ฟ แตะเมื่อเสิร์ฟแล้ว" } as const;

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
      <PageContainer width="xl">
        <header className="mb-6 flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h1 className="text-2xl md:text-3xl">ครัว</h1>
            <p className="hint mt-1">แตะรายการเพื่อเปลี่ยนสถานะ ออเดอร์ใหม่ขึ้นเอง ไม่ต้องรีเฟรช</p>
          </div>
          <div className="seg" role="group" aria-label="สถานี">
            {([["ALL", "ทั้งหมด"], ["KITCHEN", STATION_TEXT.KITCHEN], ["BAR", STATION_TEXT.BAR]] as const).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={station === k} onClick={() => setStation(k)}>{label}</button>
            ))}
          </div>
          <button className={`btn btn-sm ${sound ? "btn-brand" : ""}`} onClick={() => { setSound((s) => !s); if (!sound) chime(); }} aria-pressed={sound}>
            {sound ? <IconSound width={18} height={18} /> : <IconSoundOff width={18} height={18} />} เสียงเตือน {sound ? "เปิด" : "ปิด"}
          </button>
        </header>

        {data.items.length === 0 ? (
          <EmptyState icon={<IconCheck />} title="ไม่มีออเดอร์ค้างในครัว" hint="ออเดอร์ใหม่จะขึ้นที่นี่เอง ไม่ต้องรีเฟรช" />
        ) : (
          <>
            <div className="mb-4 min-[1200px]:hidden"><div className="seg w-full" role="tablist" aria-label="สถานะ">
              {LANES.map(([k, label, , n]) => (
                <button key={k} role="tab" aria-selected={lane === k} onClick={() => setLane(k)} className="flex flex-1 items-center justify-center gap-1.5 !px-2">{label} <span className="num">{n}</span></button>
              ))}
            </div></div>
            <div className="grid items-start gap-6 min-[1200px]:grid-cols-3">
              {LANES.map(([k, label, tone, , list = lanes[k]]) => (
                <section key={k} aria-label={label} className={lane === k ? "" : "hidden min-[1200px]:block"}>
                  <h2 className="mb-3 hidden items-center gap-2 text-lg min-[1200px]:flex">{label} <Badge tone={tone} className="num">{list.length} บิล</Badge></h2>
                  {list.length === 0 ? (
                    <p className="empty">ไม่มีรายการ{label}</p>
                  ) : (
                    <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,18rem),1fr))]">
                      {list.map((g) => {
                        const oldest = Math.max(...g.items.map((i) => ageMinutes(i.createdAt, now)));
                        const late = oldest >= LATE_AFTER_MIN;
                        return (
                          <article key={g.orderId} className={`ticket overflow-hidden ${late ? "ticket-urgent" : ""}`} aria-label={`ออเดอร์ ${g.title}`}>
                            <header className="flex items-center justify-between gap-2 px-4 pt-4">
                              <h2 className="display truncate text-2xl leading-none">{g.title}</h2>
                              <Badge tone={late ? "danger" : "neutral"} className="num">{late ? "ช้าแล้ว · " : ""}{oldest < 1 ? "เพิ่งสั่ง" : ageText(oldest)}</Badge>
                            </header>
                            <ul className="mt-2 divide-y divide-line px-2 pb-1">
                              {g.items.map((it) => (
                                <li key={it.id}>
                                  <button
                                    type="button"
                                    onClick={() => advance(it)}
                                    disabled={busy.has(it.id)}
                                    className="flex min-h-[4.5rem] w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-paper-deep disabled:opacity-60"
                                    aria-label={`${it.qty} ${it.name} ${HINT[k]}`}
                                  >
                                    <StatusMark status={it.status} size={28} />
                                    <span className="min-w-0 flex-1">
                                      <span className="block text-xl font-semibold leading-snug"><span className="num display">{it.qty}×</span> {it.name}</span>
                                      {it.note && <span className="block font-bold text-chili-deep">{it.note}</span>}
                                      {station === "ALL" && <span className="text-sm text-ink-soft">{STATION_TEXT[it.station]}</span>}
                                    </span>
                                    <span className={`btn btn-sm pointer-events-none shrink-0 ${k === "PENDING" ? "" : "btn-brand"}`}>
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
                </section>
              ))}
            </div>
          </>
        )}
      </PageContainer>
    </>
  );
}
