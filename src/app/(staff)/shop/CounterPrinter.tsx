"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Sheet } from "@/components/Sheet";
import { btConnect, btConnected, btForget, btInfo, btQueue, btSupported, btWrite, savedSend, thaiReason } from "@/lib/print/bluetooth";
import { printerState, shouldClaim, shouldPollBoard, shouldResume, showBanner, waiting } from "@/lib/print/shop/counterLogic";
import { nameSlip, tableSlip, testSlip, type SlipOpts } from "@/lib/print/shop/qrslip";
import { getPrinter, setPrinter, usePrinter, type St } from "./printerStore";

const NAME_KEY = "pos-shop-printer"; // the printer the counter chose: a different one asks before printing, and a booth printer is never used
const ON_KEY = "pos-shop-printer-on"; // this TAB was switched on by the counter (sessionStorage): only then does it carry on by itself after a page change
const MODE_KEY = "pos-shop-qr-mode"; // "A" the printer's own QR command, "B" the QR as a picture (default: the way the booth already prints)
const BACKOFF = [1, 2, 5, 10, 30]; // seconds between tries to get the printer back
const POLL_MS = 3000;
const BOARD_MS = 10000;

const readMode = (): "A" | "B" => { try { return localStorage.getItem(MODE_KEY) === "A" ? "A" : "B"; } catch { return "B"; } };
const opts = (): SlipOpts => { const o = savedSend(); return { codePage: o.codePage, marksTakeColumn: o.marksCol, feed: o.feed, qr: readMode() }; };
const savedName = () => { try { return localStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; } };
const setSt = (st: St) => { if (JSON.stringify(getPrinter().st) !== JSON.stringify(st)) setPrinter({ st }); };
const useSupported = () => useSyncExternalStore(() => () => {}, () => btSupported(), () => false); // false on the server and in the first render: no hydration mismatch

/** What the chip and the panel say. */
function describe(p: { on: boolean; name: string; st: St; pending: number; stuck: number }) {
  const waitingN = p.pending + p.stuck;
  const extra = waitingN > 0 ? ` · รอพิมพ์ ${waitingN}` : "";
  if (!p.on) return { text: `พิมพ์ QR: ปิด${extra}`, alarm: waitingN > 0 };
  switch (p.st.kind) {
    case "ready": return { text: `${p.name || "เครื่องพิมพ์"} พร้อมพิมพ์${p.stuck > 0 ? ` · ค้าง ${p.stuck}` : ""}`, alarm: false };
    case "working": return { text: p.st.text, alarm: false };
    case "lost": return { text: `หลุด ต่อใหม่ใน ${p.st.retryIn} วินาที${extra}`, alarm: true };
    case "bad": return { text: `${p.st.text}${extra}`, alarm: true };
    default: return { text: `พิมพ์ QR: ปิด${extra}`, alarm: waitingN > 0 };
  }
}
const dotOf = (p: { on: boolean; st: St }, alarm: boolean) => (alarm ? "bg-chili" : !p.on ? "bg-ink-faint" : p.st.kind === "ready" ? "bg-herb" : "bg-mustard");
const toneOf = (p: { on: boolean; st: St }, alarm: boolean) => (alarm ? "!bg-chili-wash !text-chili-deep" : !p.on ? "!bg-slip !text-ink-soft" : p.st.kind === "ready" ? "!bg-herb-wash !text-ok" : "!bg-slip !text-ink");

/** The button on the floor plan's row of buttons. It floats over nothing. */
export function PrinterChip() {
  const p = usePrinter();
  const supported = useSupported();
  if (!supported) return null;
  const d = describe(p);
  return (
    <button type="button" onClick={() => setPrinter({ open: true })} className={`btn btn-sm max-w-full !px-3 ${toneOf(p, d.alarm)}`} aria-label="เครื่องพิมพ์ QR ที่เคาน์เตอร์">
      <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${dotOf(p, d.alarm)}`} />
      <span className="truncate">{d.text}</span>
    </button>
  );
}

/**
 * The counter screen's printer, mounted once in the shop layout: it works on every shop page (never in the booth, which has its own layout).
 * The counter switches it on with "เลือกเครื่องพิมพ์"; from then on, in that tab only, it prints the slips phones ask for. It asks the queue
 * only while a slip is waiting, gets a dropped printer back by itself (1, 2, 5, 10, 30 s), only ever uses the printer the counter chose,
 * and says how it is: on the floor plan's chip, and with a strip on the other pages while a slip waits.
 */
export function CounterPrinterHost() {
  const p = usePrinter();
  const supported = useSupported();
  // a clock of its own (useNow ticks every 30 s): the strip appears 20 s after a slip was asked for
  const [now, setNow] = useState(0);
  const ticking = !p.floor && p.pending > 0;
  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => setNow(Date.now()), 5000);
    void Promise.resolve().then(() => setNow(Date.now()));
    return () => clearInterval(id);
  }, [ticking]);
  const [mode, setMode] = useState<"A" | "B">("B");
  const busy = useRef(false);
  const fails = useRef(0);
  const nextTry = useRef(0);
  const boardV = useRef("");

  useEffect(() => {
    void Promise.resolve().then(() => {
      setMode(readMode());
      // A new page of the shop, same tab: carry on only if this tab was switched on by the counter and the connected printer is the one it chose.
      let flagged = false; try { flagged = sessionStorage.getItem(ON_KEY) === "1"; } catch { /* private mode */ }
      const connected = btConnected();
      if (shouldResume({ flagged, connected, connectedName: connected ? btInfo().name : "", savedName: savedName() })) setPrinter({ on: true, name: btInfo().name, st: { kind: "ready" } });
    });
  }, []);

  const post = useCallback(async (body: object) => {
    const r = await fetch("/api/print/qr", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()) as { job?: { sessionId: string; claimId: string; url: string; tableName: string; openedAt: string } | null; stale?: number };
  }, []);

  const tick = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      if (!getPrinter().on) return;
      if (!btConnected()) {
        if (document.visibilityState !== "visible" || Date.now() < nextTry.current) return;
        setSt({ kind: "working", text: "กำลังต่อเครื่องพิมพ์" });
        try { await btQueue(() => btConnect(false)); fails.current = 0; }
        catch (e) {
          const wait = BACKOFF[Math.min(fails.current++, BACKOFF.length - 1)];
          nextTry.current = Date.now() + wait * 1000;
          setSt({ kind: "lost", text: thaiReason(e), retryIn: wait });
          return;
        }
      }
      const g = getPrinter();
      const state = printerState({ on: g.on, connected: btConnected(), connectedName: btInfo().name, savedName: savedName() });
      if (state === "other") { setSt({ kind: "bad", text: `เครื่องที่ต่ออยู่ (${btInfo().name}) ไม่ใช่เครื่องของร้าน` }); return; }
      if (!shouldClaim({ state, pending: g.pending, visible: document.visibilityState === "visible" })) { if (state === "ok") setSt({ kind: "ready" }); return; } // nothing waiting: no request to the server
      const r = await post({ action: "claim" });
      if (!r.job) { setSt({ kind: "ready" }); return; }
      const j = r.job;
      setSt({ kind: "working", text: `กำลังพิมพ์ ${j.tableName}` });
      const o = opts(), sd = savedSend();
      const bytes = tableSlip({ tableName: j.tableName, url: j.url, openedAt: j.openedAt }, o);
      await btQueue(async () => { const c = await btConnect(false); await btWrite(c, bytes, sd); });
      await post({ action: "done", sessionId: j.sessionId, claimId: j.claimId }); // only after the whole slip reached the printer
      setSt({ kind: "ready" });
    } catch (e) {
      // a failed print is not confirmed: the request stays in the queue and is taken again after 30 s
      nextTry.current = 0;
      setSt(btConnected() ? { kind: "bad", text: "ส่งไปพิมพ์ไม่สำเร็จ จะลองใหม่เอง" } : { kind: "lost", text: thaiReason(e), retryIn: BACKOFF[0] });
    } finally { busy.current = false; }
  }, [post]);

  useEffect(() => {
    if (!p.on) return;
    const first = setTimeout(() => void tick(), 300);
    const id = setInterval(() => void tick(), POLL_MS);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [p.on, tick]);

  // On the other shop pages nobody feeds the host the board: read it here, only while this screen prints or a slip is known to wait.
  const poll = shouldPollBoard({ floorShown: p.floor, on: p.on, pending: p.pending + p.stuck, visible: true });
  useEffect(() => {
    if (!poll) return;
    let live = true;
    const read = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch(`/api/live/pos?v=${boardV.current}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
        if (!res.ok || !live) return;
        const b = (await res.json()) as { v: string; unchanged?: boolean; tables?: { session: { askedAt: string | null; printedAt: string | null } | null }[] };
        if (b.unchanged || !b.tables) return;
        boardV.current = b.v;
        const w = waiting(b.tables, Date.now());
        setPrinter({ pending: w.pending, stuck: w.stuck, oldest: w.oldest });
      } catch { /* try again next time */ }
    };
    const first = setTimeout(() => void read(), 500);
    const id = setInterval(() => void read(), BOARD_MS);
    return () => { live = false; clearTimeout(first); clearInterval(id); };
  }, [poll]);

  async function choose() {
    setSt({ kind: "working", text: "เลือกเครื่องพิมพ์" });
    try {
      await btQueue(() => btConnect(true));
      const n = btInfo().name;
      const last = savedName();
      if (last && last !== n && !window.confirm(`ครั้งก่อนเครื่องนี้ใช้ ${last}\nตอนนี้เลือก ${n} ใช่ไหม`)) { btForget(); setPrinter({ on: false, name: "", st: { kind: "off" } }); return; }
      try { localStorage.setItem(NAME_KEY, n); sessionStorage.setItem(ON_KEY, "1"); } catch { /* private mode */ }
      fails.current = 0; nextTry.current = 0;
      setPrinter({ on: true, name: n, st: { kind: "ready" } });
    } catch (e) { setPrinter({ on: false, st: { kind: "bad", text: thaiReason(e) } }); }
  }
  function stop() { try { sessionStorage.removeItem(ON_KEY); } catch { /* private mode */ } btForget(); setPrinter({ on: false, name: "", st: { kind: "off" } }); }

  /** a one-off print from the panel (name line, test slip); never touches the queue */
  async function direct(make: (o: SlipOpts) => Uint8Array, label: string) {
    if (busy.current) return;
    busy.current = true;
    try {
      if (btConnected() && btInfo().name !== savedName()) throw new Error("other");
      setSt({ kind: "working", text: label });
      const bytes = make(opts()), sd = savedSend();
      await btQueue(async () => { const c = await btConnect(false); await btWrite(c, bytes, sd); });
      setSt({ kind: "ready" });
    } catch (e) { setSt({ kind: "bad", text: e instanceof Error && e.message === "other" ? "เครื่องที่ต่ออยู่ไม่ใช่เครื่องของร้าน" : thaiReason(e) }); } finally { busy.current = false; }
  }
  async function printStale() { try { await post({ action: "stale" }); setPrinter({ pending: p.pending + p.stuck, stuck: 0 }); nextTry.current = 0; void tick(); } catch { setSt({ kind: "bad", text: "ส่งคำสั่งไม่สำเร็จ ลองอีกครั้ง" }); } }

  if (!supported) return null;
  const d = describe(p);
  const url = typeof location === "undefined" ? "" : `${location.origin}/t/TESTxxxxxxxxxxxx`;
  const banner = showBanner({ floorShown: p.floor, pending: p.pending, stuck: p.stuck, oldest: p.oldest, now });
  return (
    <>
      {banner && (
        <Link href="/shop" role="status" className="no-print flex min-h-11 items-center gap-2 bg-chili-wash px-4 py-2 text-sm font-semibold leading-[1.5] text-chili-deep">
          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-chili" />
          <span className="min-w-0 flex-1">มีใบ QR รอพิมพ์ {p.pending + p.stuck} ใบ{!p.on ? " · เครื่องพิมพ์ปิดอยู่" : d.alarm ? " · เครื่องพิมพ์ไม่พร้อม" : ""}</span>
          <span className="shrink-0 underline underline-offset-4">ไปผังโต๊ะ</span>
        </Link>
      )}
      <Sheet open={p.open} onClose={() => setPrinter({ open: false })} title="พิมพ์ QR ที่เคาน์เตอร์">
        <div className="grid gap-3">
          <p className="leading-[1.5] text-ink-soft">ใช้จอนี้ต่อเครื่องพิมพ์ แล้วเปิดหน้าเว็บของร้านค้างไว้ ใครเปิดโต๊ะจากมือถือเครื่องไหน ใบ QR ก็ออกที่นี่ ใบจะออกทุกหน้าของร้าน (ไม่ใช่หน้าบูธ) ถ้าปิดหน้านี้หรือจอดับ ใบจะไม่ออก</p>
          <p role="status" className={`rounded-xl px-3 py-2.5 text-[0.9375rem] font-semibold leading-[1.5] ${toneOf(p, d.alarm)}`}>{d.text}</p>
          {!p.on ? (
            <button type="button" className="btn btn-brand btn-lg w-full" onClick={choose}>เลือกเครื่องพิมพ์</button>
          ) : (
            <>
              <button type="button" className="btn w-full" onClick={() => direct((o) => nameSlip(p.name || btInfo().name || "เครื่องพิมพ์", o), "พิมพ์ชื่อเครื่อง")}>พิมพ์ชื่อเครื่อง 1 บรรทัด</button>
              <button type="button" className="btn w-full" onClick={() => direct((o) => testSlip(url, o), "พิมพ์ใบทดสอบ")}>พิมพ์ใบทดสอบ QR (แบบ A กับ B ในใบเดียว)</button>
              {p.stuck > 0 && <button type="button" className="btn btn-brand w-full" onClick={printStale}>พิมพ์ใบที่ค้าง {p.stuck} ใบ</button>}
              <div role="group" aria-label="วิธีพิมพ์ QR" className="grid gap-2">
                <span className="text-sm text-ink-soft">สแกนติดแบบไหน ใช้แบบนั้น · A ใช้คำสั่ง QR ของเครื่อง · B ส่งเป็นรูป (ค่าเริ่มต้น)</span>
                <div className="grid grid-cols-2 gap-2">
                  {(["A", "B"] as const).map((m) => (
                    <button key={m} type="button" aria-pressed={mode === m} className={`btn ${mode === m ? "btn-brand" : ""}`} onClick={() => { setMode(m); try { localStorage.setItem(MODE_KEY, m); } catch { /* private mode */ } }}>แบบ {m}</button>
                  ))}
                </div>
              </div>
              <button type="button" className="btn btn-quiet w-full underline underline-offset-4" onClick={stop}>เลิกใช้เครื่องนี้พิมพ์ QR</button>
            </>
          )}
        </div>
      </Sheet>
    </>
  );
}
