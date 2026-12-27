"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Sheet } from "@/components/Sheet";
import { btConnect, btConnected, btForget, btInfo, btQueue, btSupported, btWrite, savedSend, thaiReason } from "@/lib/print/bluetooth";
import { nameSlip, tableSlip, testSlip, type SlipOpts } from "@/lib/print/shop/qrslip";

const NAME_KEY = "pos-shop-printer"; // the printer this screen used last time: a different one asks before printing
const MODE_KEY = "pos-shop-qr-mode"; // "A" the printer's own QR command, "B" the QR as a picture (default: the way the booth already prints)
const BACKOFF = [1, 2, 5, 10, 30]; // seconds between tries to get the printer back
const POLL_MS = 3000;

type St = { kind: "off" } | { kind: "ready" } | { kind: "working"; text: string } | { kind: "lost"; text: string; retryIn: number } | { kind: "bad"; text: string };

const readMode = (): "A" | "B" => { try { return localStorage.getItem(MODE_KEY) === "A" ? "A" : "B"; } catch { return "B"; } };
const opts = (): SlipOpts => { const o = savedSend(); return { codePage: o.codePage, marksTakeColumn: o.marksCol, feed: o.feed, qr: readMode() }; };

/**
 * The counter screen. One restaurant screen stays open at the counter with the printer connected; whoever opens a table on any phone,
 * the QR slip comes out here (the phone only files a request; this screen takes it from the queue and prints it).
 * Pressing "เลือกเครื่องพิมพ์" once after the page opens turns it on; it asks the queue every few seconds while the page is open and
 * the printer is connected, tries to get a dropped printer back by itself (1, 2, 5, 10, 30 s), and always says how it is.
 */
export function CounterPrinter({ pending, stale }: { /** slips waiting right now (asked in the last 10 minutes, not printed yet): the floor plan says so, so this screen asks the server only then */ pending: number; /** asked longer ago than that: only the button prints them */ stale: number }) {
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState(false);
  const [st, setSt] = useState<St>({ kind: "off" });
  const [mode, setMode] = useState<"A" | "B">("B");
  const [name, setName] = useState("");
  const supported = useSyncExternalStore(() => () => {}, () => btSupported(), () => false); // false on the server and in the first render: no hydration mismatch
  const pendingRef = useRef(pending);
  useEffect(() => { pendingRef.current = pending; });
  const busy = useRef(false);
  const fails = useRef(0);
  const nextTry = useRef(0);
  useEffect(() => {
    void Promise.resolve().then(() => {
      setMode(readMode());
      // back on the floor plan with the printer still connected (the connection outlives the page): pick up where it was left
      if (btConnected()) { setName(btInfo().name); setOn(true); setSt({ kind: "ready" }); }
    });
  }, []);

  const post = useCallback(async (body: object) => {
    const r = await fetch("/api/print/qr", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()) as { job?: { sessionId: string; claimId: string; url: string; tableName: string; openedAt: string } | null; stale?: number };
  }, []);

  const tick = useCallback(async () => {
    if (busy.current || document.visibilityState !== "visible") return;
    busy.current = true;
    try {
      if (!btConnected()) {
        if (Date.now() < nextTry.current) return;
        setSt({ kind: "working", text: "กำลังต่อเครื่องพิมพ์" });
        try { await btQueue(() => btConnect(false)); fails.current = 0; setSt({ kind: "ready" }); }
        catch (e) {
          const wait = BACKOFF[Math.min(fails.current++, BACKOFF.length - 1)];
          nextTry.current = Date.now() + wait * 1000;
          setSt({ kind: "lost", text: thaiReason(e), retryIn: wait });
          return;
        }
      }
      if (pendingRef.current === 0) { setSt({ kind: "ready" }); return; } // nothing waiting: no request to the server
      const r = await post({ action: "claim" });
      if (!r.job) { setSt({ kind: "ready" }); return; }
      const j = r.job;
      setSt({ kind: "working", text: `กำลังพิมพ์ ${j.tableName}` });
      const o = opts(), s = savedSend();
      const bytes = tableSlip({ tableName: j.tableName, url: j.url, openedAt: j.openedAt }, o);
      await btQueue(async () => { const c = await btConnect(false); await btWrite(c, bytes, s); });
      await post({ action: "done", sessionId: j.sessionId, claimId: j.claimId }); // only after the whole slip reached the printer
      setSt({ kind: "ready" });
    } catch (e) {
      // a failed print is not confirmed: the request stays in the queue and is taken again after 30 s
      nextTry.current = 0;
      setSt(btConnected() ? { kind: "bad", text: "ส่งไปพิมพ์ไม่สำเร็จ จะลองใหม่เอง" } : { kind: "lost", text: thaiReason(e), retryIn: BACKOFF[0] });
    } finally { busy.current = false; }
  }, [post]);

  useEffect(() => {
    if (!on) return;
    const first = setTimeout(() => void tick(), 300);
    const id = setInterval(() => void tick(), POLL_MS);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [on, tick]);

  async function choose() {
    setSt({ kind: "working", text: "เลือกเครื่องพิมพ์" });
    try {
      await btQueue(() => btConnect(true));
      const n = btInfo().name;
      let last = ""; try { last = localStorage.getItem(NAME_KEY) ?? ""; } catch { /* private mode */ }
      if (last && last !== n && !window.confirm(`ครั้งก่อนเครื่องนี้ใช้ ${last}\nตอนนี้เลือก ${n} ใช่ไหม`)) { btForget(); setOn(false); setSt({ kind: "off" }); return; }
      try { localStorage.setItem(NAME_KEY, n); } catch { /* private mode */ }
      setName(n); fails.current = 0; nextTry.current = 0; setOn(true); setSt({ kind: "ready" });
    } catch (e) { setOn(false); setSt({ kind: "bad", text: thaiReason(e) }); }
  }
  function stop() { setOn(false); btForget(); setName(""); setSt({ kind: "off" }); }

  /** a one-off print from the panel (name line, test slip); never touches the queue */
  async function direct(make: (o: SlipOpts) => Uint8Array, label: string) {
    if (busy.current) return;
    busy.current = true;
    try {
      setSt({ kind: "working", text: label });
      const bytes = make(opts()), s = savedSend();
      await btQueue(async () => { const c = await btConnect(false); await btWrite(c, bytes, s); });
      setSt({ kind: "ready" });
    } catch (e) { setSt({ kind: "bad", text: thaiReason(e) }); } finally { busy.current = false; }
  }
  async function printStale() { try { await post({ action: "stale" }); nextTry.current = 0; void tick(); } catch { setSt({ kind: "bad", text: "ส่งคำสั่งไม่สำเร็จ ลองอีกครั้ง" }); } }

  if (!supported) return null;
  const label = !on ? "พิมพ์ QR ที่เครื่องนี้: ปิด" : st.kind === "ready" ? `${name || "เครื่องพิมพ์"} พร้อมพิมพ์` : st.kind === "working" ? st.text : st.kind === "lost" ? `หลุด ต่อใหม่ใน ${st.retryIn} วินาที` : st.kind === "bad" ? st.text : "";
  const tone = !on ? "bg-slip text-ink-soft" : st.kind === "ready" ? "bg-herb-wash text-ok" : st.kind === "working" ? "bg-slip text-ink" : "bg-chili-wash text-chili-deep";
  const url = typeof location === "undefined" ? "" : `${location.origin}/t/TESTxxxxxxxxxxxx`;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`btn btn-sm max-w-full !px-3 ${tone}`} aria-label="เครื่องพิมพ์ QR ที่เคาน์เตอร์">
        <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${!on ? "bg-ink-faint" : st.kind === "ready" ? "bg-herb" : st.kind === "working" ? "bg-mustard" : "bg-chili"}`} />
        <span className="truncate">{!on ? "พิมพ์ QR: ปิด" : label}</span>
        {on && stale > 0 && <span className="num rounded-full bg-chili px-1.5 text-xs text-onbrand">{stale}</span>}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="พิมพ์ QR ที่เคาน์เตอร์">
        <div className="grid gap-3">
          <p className="leading-[1.5] text-ink-soft">ใช้จอนี้ต่อเครื่องพิมพ์ แล้วเปิดหน้าเว็บค้างไว้ ใครเปิดโต๊ะจากมือถือเครื่องไหน ใบ QR ก็ออกที่นี่ ถ้าปิดหน้านี้หรือจอดับ ใบจะไม่ออก</p>
          <p role="status" className={`rounded-xl px-3 py-2.5 text-[0.9375rem] font-semibold leading-[1.5] ${tone}`}>{label}</p>
          {!on ? (
            <button type="button" className="btn btn-brand btn-lg w-full" onClick={choose}>เลือกเครื่องพิมพ์</button>
          ) : (
            <>
              <button type="button" className="btn w-full" onClick={() => direct((o) => nameSlip(name || btInfo().name || "เครื่องพิมพ์", o), "พิมพ์ชื่อเครื่อง")}>พิมพ์ชื่อเครื่อง 1 บรรทัด</button>
              <button type="button" className="btn w-full" onClick={() => direct((o) => testSlip(url, o), "พิมพ์ใบทดสอบ")}>พิมพ์ใบทดสอบ QR (แบบ A กับ B ในใบเดียว)</button>
              {stale > 0 && <button type="button" className="btn btn-brand w-full" onClick={printStale}>พิมพ์ใบที่ค้าง {stale} ใบ</button>}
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
