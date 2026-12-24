"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { IconCheck, IconSound, IconSoundOff, STATION_TEXT } from "@/components/icons";
import { OnlineBanner } from "@/components/OnlineBanner";
import { EmptyState, PageContainer } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { IconClock } from "@/components/icons";
import { ageMinutes, ageText } from "@/lib/time";
import { PushToggle } from "./PushToggle";
import { kindsFor, SAY, SAY_EN, readSound, readStation, SOUND_KEY, STATION_KEY, type Station } from "@/lib/kitchenSound";
import { useLive } from "@/lib/useLive";
import { useNow } from "@/lib/useNow";
import type { KitchenData, KitchenItem } from "@/server/live";
import { stepItemAction } from "../actions";

type Initial = KitchenData & { v: string };
const LATE_AFTER_MIN = 15;

/** Two short tones; WebAudio so there is no file to load on a bad connection. */
let sharedCtx: AudioContext | null = null;
/** One audio context for the whole page (iPhone allows it to start only after a tap, and it must be resumed before playing). */
function audio(): AudioContext | null {
  try { sharedCtx ??= new AudioContext(); return sharedCtx; } catch { return null; }
}
/** Call from inside a tap or key press: wakes the sound (chime) and the voice (speech) for the rest of this page. */
export function wake() {
  try { void audio()?.resume(); } catch { /* ignore */ }
  try { const s = window.speechSynthesis; if (s) { s.getVoices(); const u = new SpeechSynthesisUtterance(""); u.volume = 0; s.speak(u); } } catch { /* ignore */ }
}

function chime() {
  try {
    const ctx = audio();
    if (!ctx) return;
    void ctx.resume();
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
  } catch {
    /* no audio available - the visual cue is enough */
  }
}

/** The floor staff's voice alert: just "อาหารเสร็จแล้ว" (no table, no dishes). English fallback when the device has no Thai voice. */
export function sayServed() {
  try {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") { chime(); return; }
    const voices = synth.getVoices();
    const thai = voices.find((v) => v.lang.toLowerCase().replace("_", "-").startsWith("th"));
    const en = voices.find((v) => v.lang.toLowerCase().replace("_", "-").startsWith("en"));
    synth.cancel();
    const u = new SpeechSynthesisUtterance(thai ? "อาหารเสร็จแล้ว" : "Food is ready");
    u.lang = thai ? "th-TH" : "en-US";
    const v = thai ?? en; if (v) u.voice = v;
    u.onerror = (e) => { if (e.error !== "interrupted" && e.error !== "canceled") chime(); };
    synth.speak(u);
  } catch { chime(); }
}

/** Say it with the device voice: Thai if the device has a Thai voice, else the two English words "Kitchen order" / "Bar order". Speech impossible -> the chime. One phrase per kind, never over each other. */
function say(kinds: Station[]) {
  try {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") { chime(); return; }
    const voices = synth.getVoices();
    const thai = voices.find((v) => v.lang.toLowerCase().replace("_", "-").startsWith("th"));
    const en = voices.find((v) => v.lang.toLowerCase().replace("_", "-").startsWith("en"));
    synth.cancel();
    kinds.forEach((k, i) => {
      const u = new SpeechSynthesisUtterance(thai ? SAY[k] : SAY_EN[k]);
      u.lang = thai ? "th-TH" : "en-US";
      const v = thai ?? en; if (v) u.voice = v;
      if (i === 0) u.onerror = (e) => { if (e.error !== "interrupted" && e.error !== "canceled") chime(); }; // our own cancel() between phrases is not a failure
      synth.speak(u);
    });
  } catch { chime(); }
}

export function KitchenBoard({ initial, pushKey = null }: { initial: Initial; pushKey?: string | null }) {
  const { data, stale, refresh } = useLive<Initial>("/api/live/kitchen", initial, 3000);
  const now = useNow();
  const toast = useToast();
  const [sound, setSoundState] = useState(false);
  const [unlocked, setUnlocked] = useState(true); // false: sound is on but the browser has not had a tap yet (iPhone stays silent until then)
  const setSound = (on: boolean) => { setSoundState(on); try { localStorage.setItem(SOUND_KEY, on ? "1" : "0"); } catch { /* private mode */ } };
  useEffect(() => {
    let on = false; try { on = readSound(localStorage.getItem(SOUND_KEY)); } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the saved choice after hydration (localStorage does not exist on the server)
    setSoundState(on);
    if (!on) return;
    // Every fresh page load starts silent on iPhone, whatever happened before: wake both sound and voice on the first finished tap or key.
    setUnlocked(false);
    try { window.speechSynthesis?.getVoices(); } catch { /* ignore */ }
    const go = () => { wake(); setUnlocked(true); };
    window.addEventListener("pointerup", go, { once: true });
    window.addEventListener("keydown", go, { once: true });
    return () => { window.removeEventListener("pointerup", go); window.removeEventListener("keydown", go); };
  }, []);
  const stationRef = useRef<"ALL" | "KITCHEN" | "BAR">("ALL");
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
    if (fresh.length > 0 && sound) { const k = kindsFor(fresh, stationRef.current); if (k.length > 0) say(k); }
  }, [data.items, sound]);

  // The kitchen's job ends at "ทำเสร็จ": finished dishes leave this screen and wait on the waiter's page (บิล/โต๊ะ).
  const [pushTopic, setPushTopic] = useState<"KITCHEN" | "BAR" | "SERVE">("KITCHEN");
  useEffect(() => { void Promise.resolve().then(() => { try { const v = localStorage.getItem("pos-push-topic"); if (v === "BAR" || v === "SERVE") setPushTopic(v); } catch { /* ignore */ } }); }, []);
  const [station, setStationState] = useState<"ALL" | "KITCHEN" | "BAR">("ALL");
  const setStation = (k: "ALL" | "KITCHEN" | "BAR") => { setStationState(k); try { localStorage.setItem(STATION_KEY, k); } catch { /* private mode */ } };
  useEffect(() => {
    let k: "ALL" | "KITCHEN" | "BAR" = "ALL"; try { k = readStation(localStorage.getItem(STATION_KEY)); } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring the saved tab after hydration (localStorage does not exist on the server)
    setStationState(k);
  }, []);
  useEffect(() => { stationRef.current = station; }, [station]);
  const mine = useMemo(() => data.items.filter((i) => i.status !== "READY" && (station === "ALL" || i.station === station)), [data.items, station]);
  /** One ticket per order, oldest dish first; each dish has one done button. */
  const tickets = useMemo(() => {
    const m = new Map<string, { orderId: string; title: string; items: KitchenItem[] }>();
    for (const it of mine) {
      const g = m.get(it.orderId) ?? { orderId: it.orderId, title: it.tableName ?? `กลับบ้าน #${it.orderNo}`, items: [] };
      g.items.push(it);
      m.set(it.orderId, g);
    }
    const at = (g: { items: KitchenItem[] }) => Math.min(...g.items.map((i) => new Date(i.createdAt).getTime()));
    return [...m.values()].sort((a, b) => at(a) - at(b));
  }, [mine]);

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
        toast(`${it.name} ${it.tableName ?? `กลับบ้าน #${it.orderNo}`} เสร็จ`, "ok", { label: "ย้อน", run: () => { void undo(); } });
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
          <h1 className="sr-only">ครัว</h1>
          <div className="hscroll flex min-w-0 basis-full gap-1 rounded-[14px] bg-paper-deep p-1 sm:flex-none sm:basis-auto" role="group" aria-label="สถานี">
            {([["ALL", "ทั้งหมด"], ["KITCHEN", STATION_TEXT.KITCHEN], ["BAR", STATION_TEXT.BAR]] as const).map(([k, label]) => {
              const n = data.items.filter((i) => i.status !== "READY" && (k === "ALL" || i.station === k)).length;
              return (
                <button key={k} type="button" aria-pressed={station === k} onClick={() => setStation(k)}
                  className={`flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] px-4 text-[0.9375rem] transition-colors duration-150 ${station === k ? "bg-slip font-bold text-ink shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)]" : "font-medium text-ink-soft hover:text-ink"}`}>
                  {label}<span className="num">{n}</span>
                </button>
              );
            })}
          </div>
          <p className="hidden text-sm text-ink-soft xl:block">เรียงเก่าสุดก่อน แตะ เสร็จ แล้วจานส่งไปที่เด็กเสิร์ฟ</p>
          <span className="mr-auto max-sm:hidden" />
          <button className={`btn shrink-0 max-sm:!px-3 ${sound ? "btn-brand" : ""}`} onClick={() => { const on = !sound; setSound(on); setUnlocked(true); if (on) wake(); if (on) say([station === "BAR" ? "BAR" : "KITCHEN"]); else window.speechSynthesis?.cancel(); }} aria-pressed={sound} aria-label={`เสียงเตือน ${sound ? "เปิด" : "ปิด"}`}>
            {sound ? <IconSound width={20} height={20} /> : <IconSoundOff width={20} height={20} />}
            <span className="max-sm:hidden">เสียงเตือน {sound ? "เปิด" : "ปิด"}</span><span className="sm:hidden">{sound ? "เปิด" : "ปิด"}</span>
          </button>
          <select aria-label="แจ้งเตือนมือถือของ" className="field !min-h-14 !w-auto shrink-0 !py-0" value={pushTopic} onChange={(e) => { const v = e.target.value === "BAR" ? "BAR" : e.target.value === "SERVE" ? "SERVE" : "KITCHEN"; setPushTopic(v); try { localStorage.setItem("pos-push-topic", v); } catch { /* private mode */ } }}>
            <option value="KITCHEN">ครัว</option><option value="BAR">บาร์</option><option value="SERVE">เสิร์ฟ</option>
          </select>
          <PushToggle publicKey={pushKey} station={pushTopic} toast={toast} />
        </header>
        {sound && !unlocked && <p role="status" className="mb-3 rounded-xl bg-chili-wash px-3 py-2.5 text-sm font-semibold text-chili-deep">เสียงเตือนเปิดอยู่ แต่เครื่องนี้ยังไม่เล่นเสียงจนกว่าจะแตะหน้าจอหนึ่งครั้ง แตะตรงไหนก็ได้</p>}

        {tickets.length === 0 ? (
          <EmptyState icon={<IconCheck />} title="ไม่มีออเดอร์ค้างในครัว" hint="ออเดอร์ใหม่จะขึ้นที่นี่เอง ไม่ต้องรีเฟรช" />
        ) : (
          <div className="grid items-start gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,17rem),1fr))]">
            {tickets.map((g) => {
              const oldest = Math.max(...g.items.map((i) => ageMinutes(i.createdAt, now)));
              const late = oldest >= LATE_AFTER_MIN;
              return (
                <article key={g.orderId} className={`card p-4 ${late ? "!shadow-[0_0_0_2px_var(--color-chili)]" : ""}`} aria-label={`ออเดอร์ ${g.title}`}>
                  <header className="flex items-center gap-2">
                    <h2 className="min-w-0 flex-1 truncate text-lg font-bold leading-[1.5]">{g.title}</h2>
                    <span className={`num shrink-0 whitespace-nowrap rounded-lg px-2 py-0.5 text-xs font-semibold ${late ? "bg-chili-wash text-chili-deep" : "bg-paper-deep text-ink-soft"}`}><IconClock width={13} height={13} aria-hidden="true" className="mr-1 inline-block align-[-2px]" />{late && "ช้าแล้ว · "}{oldest < 1 ? "เพิ่งสั่ง" : ageText(oldest)}</span>
                  </header>
                  <ul className="mt-2 border-t border-line">
                    {g.items.map((it, n) => (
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
                          className={`grid h-12 min-w-[5.25rem] shrink-0 place-items-center rounded-xl px-3.5 font-semibold leading-[1.45] transition-transform active:scale-95 disabled:opacity-60 motion-reduce:transition-none ${n === 0 ? "bg-brand text-onbrand" : "bg-slip text-ink shadow-[inset_0_0_0_1.5px_var(--color-edge)]"}`}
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
