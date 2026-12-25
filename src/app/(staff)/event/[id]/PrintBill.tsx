"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { IconCheck, IconPrint } from "@/components/icons";
import { btConnect, btForget, btInfo, btQueue, btStatus, btSupported, btWrite, decodeStatus, savedSend, setStatusWorks, statusWorks, StepError, thaiReason } from "@/lib/print/bluetooth";
import { renderBoothBill } from "@/lib/print/booth/render";
import { boothTextParts } from "@/lib/print/booth/text";
import type { Bill } from "@/lib/print/common";
import type { BoothReceipt } from "@/server/booth";

/** What the done screen knows about a sale made with no signal (nothing is on the server yet). */
export type PrintOffline = { queueLabel: string; total: number; change: number; paid: { method: "CASH" | "PROMPTPAY"; amount: number }[]; bill: { name: string; qty: number; sum: number }[] };

const FOOT = "ขอบคุณที่มาอุดหนุนครับ";
const MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const when = (d: Date) => { const l = new Date(d.getTime() + 7 * 3600_000); return `${l.getUTCDate()} ${MON[l.getUTCMonth()]} ${String((l.getUTCFullYear() + 543) % 100).padStart(2, "0")} ${String(l.getUTCHours()).padStart(2, "0")}:${String(l.getUTCMinutes()).padStart(2, "0")}`; };

/** Same picture for a saved bill (read back from the server) and for one still on this device. */
type Sheet = { bill: Bill; name: string; foot: string };
async function billOf(orderId: string, boothName: string, off: PrintOffline | null): Promise<Sheet> {
  if (off) {
    const s = off.bill.reduce((n, b) => n + b.sum, 0), extra = off.total - s;
    const cash = off.paid.filter((p) => p.method === "CASH").reduce((n, p) => n + p.amount, 0), got = cash + off.change;
    const bill: Bill = {
      by: "", at: when(new Date()), k: off.queueLabel, off: true,
      it: off.bill.map((b) => ({ q: b.qty, n: b.name, p: b.sum / b.qty / 100 })),
      exact: { s, d: extra < 0 ? -extra : 0, v: extra > 0 ? extra : 0, t: off.total },
      pay: off.paid.length > 1 ? off.paid.map((p) => [p.method === "CASH" ? "เงินสด" : "โอน", p.amount / 100]) : [[off.paid[0]?.method === "CASH" ? "เงินสด" : "โอน", off.total / 100]],
      ...(cash > 0 ? { got: got / 100 } : {}),
    };
    return { bill, name: boothName, foot: FOOT };
  }
  // a plain GET with a time limit: a slow network must not hold up the next sale, and a stuck read ends by itself
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 8000);
  let x: BoothReceipt;
  try {
    const res = await fetch(`/api/live/booth-receipt/${encodeURIComponent(orderId)}`, { signal: ac.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    x = ((await res.json()) as { receipt: BoothReceipt }).receipt;
  } finally { clearTimeout(timer); }
  const cashPays = x.pays.filter((p) => p.method === "CASH"), cashGot = cashPays.reduce((n, p) => n + p.received, 0);
  const bill: Bill = {
    no: String(x.no).padStart(4, "0"), by: "", at: when(new Date(x.paidAt)), k: x.queueLabel, svcBp: x.serviceBp,
    it: x.items.map((i) => ({ q: i.qty, n: i.name, p: i.price / 100, ...(i.note ? { o: i.note } : {}) })),
    exact: { s: x.subtotal, d: x.discount, v: x.service, t: x.total },
    pay: x.pays.length > 1 ? x.pays.map((p) => [p.method === "CASH" ? "เงินสด" : "โอน", p.amount / 100]) : [[(x.payMethod ?? x.pays[0]?.method) === "CASH" ? "เงินสด" : "โอน", x.total / 100]],
    ...(cashPays.length ? { got: (x.pays.length > 1 ? cashGot : x.received) / 100 } : {}),
  };
  return { bill, name: x.boothName.trim().startsWith("บูธ") ? x.boothName.trim() : `บูธ ${x.boothName}`, foot: x.footer || FOOT };
}

const toFile = async (dataUrl: string, name: string) => new File([await (await fetch(dataUrl)).blob()], name, { type: "image/png" });

/**
 * "พิมพ์บิล". With Web Bluetooth (Bluefy): the saved bill is sent to the printer as text, one job at a time.
 * Without it: the picture is drawn BEFORE the tap (iOS refuses a share started after waiting) and the tap opens the share sheet.
 * Closing the sheet or any failure never blocks the screen and never touches the bill.
 */
export function PrintBill({ orderId, boothName, offline, children }: { orderId: string; boothName: string; offline: PrintOffline | null; /** the sell-next button: it sits in the same row as print, pinned to the bottom of a short screen */ children?: React.ReactNode }) {
  const direct = useSyncExternalStore(() => () => {}, () => btSupported(), () => false);
  const [st, setSt] = useState<"drawing" | "ready" | "failed">("drawing");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [fallback, setFallback] = useState(false);
  const [tries, setTries] = useState(0);
  const [off] = useState(offline); // a finished sale never changes
  const [bt, setBt] = useState<{ s: "idle" | "busy" | "sent" | "failed"; msg: string }>({ s: "idle", msg: "" });
  const alive = useRef(true);
  const btnRef = useRef<HTMLButtonElement>(null);
  const lock = useRef(false); // one tap = one job, even for two taps in the same instant
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    let live = true;
    billOf(orderId, boothName, off).then(async (sh) => {
      if (!live) return;
      if (direct) { setSheet(sh); setSt("ready"); return; }
      const png = await renderBoothBill(sh.bill, sh.name, sh.foot);
      const f = await toFile(png, `bill-${(off?.queueLabel ?? orderId).replace(/[^\w-]/g, "")}.png`);
      if (live) { setFile(f); setUrl(png); setSt("ready"); }
    }).catch(() => { if (live) setSt("failed"); });
    return () => { live = false; };
  }, [orderId, boothName, off, tries, direct]);
  const printDirect = useCallback(() => {
    if (!sheet || bt.s === "busy" || lock.current) return;
    lock.current = true;
    const fresh = !btInfo().known; // a printer picked just now: if it cannot print, forget it so the next try asks again
    setBt({ s: "busy", msg: "กำลังพิมพ์…" });
    const set = (v: { s: "idle" | "busy" | "sent" | "failed"; msg: string }) => { if (alive.current) setBt(v); };
    const o = savedSend();
    const job = boothTextParts(sheet.bill, sheet.name, sheet.foot, { codePage: o.codePage, marksTakeColumn: o.marksCol, feed: o.feed, logo: false });
    // the first tap must reach the chooser straight away (iOS needs the tap): the job bytes are already built
    void btQueue(async () => { const c = await btConnect(false, (x) => set({ s: "busy", msg: `กำลังพิมพ์… ${x}` })); const step = (x: string) => set({ s: "busy", msg: `กำลังพิมพ์… ${x}` });
      if (job.logo) { try { await btWrite(c, job.logo, o, step); } catch { /* the logo is a bonus: the text still prints */ } }
      const w = await btWrite(c, job.text, o, step);
      // only where the test page saw this printer answer: one short question about the paper, never longer than half a second, nothing is printed
      let paper: "ok" | "out" | "near" | null = null;
      if (statusWorks()) { step("เช็กกระดาษ"); const r = await btStatus(c, 4, 500); if (r.bytes) { const d = decodeStatus(4, r.bytes[0]); if (!d.valid || r.bytes.length !== 1) setStatusWorks(false); /* not a real answer: stop asking */ else paper = d.problem === "paper" ? "out" : d.problem === "nearend" ? "near" : "ok"; } }
      return { w, paper }; })
      .then(({ paper }) => set(paper === "out" ? { s: "failed", msg: "กระดาษหมด ใส่กระดาษแล้วกดพิมพ์อีกครั้ง" } : { s: "sent", msg: `${paper === "ok" ? "พิมพ์สำเร็จ" : paper === "near" ? "พิมพ์สำเร็จ · กระดาษใกล้หมด เตรียมม้วนใหม่" : "ส่งไปเครื่องพิมพ์แล้ว"}` }))
      .finally(() => { lock.current = false; })
      .catch((e) => { if (fresh) btForget(); set({ s: "failed", msg: `พิมพ์ไม่สำเร็จ ตอน: ${e instanceof StepError ? `${e.step.replace(/\s*\([^)]*\)/g, "")} — ${thaiReason(e)}` : thaiReason(e)} · เปิดเครื่องพิมพ์ให้พร้อมแล้วกดลองอีกครั้ง` }); });
  }, [sheet, bt.s]);
  /** Pick another printer without reloading: let go of the old one first (link cut), open the chooser, and forget the new one too if it cannot be reached. Prints nothing. */
  const changePrinter = useCallback(() => {
    if (bt.s === "busy" || lock.current) return;
    lock.current = true;
    setBt({ s: "busy", msg: "เลือกเครื่องพิมพ์…" });
    const set = (v: { s: "idle" | "busy" | "sent" | "failed"; msg: string }) => { if (alive.current) setBt(v); };
    btForget();
    void btQueue(() => btConnect(false, (x) => set({ s: "busy", msg: `เลือกเครื่องพิมพ์… ${x}` })))
      .then(() => set({ s: "sent", msg: `เลือกเครื่อง ${btInfo().name} แล้ว กดพิมพ์ได้เลย` }))
      .catch((e) => { btForget(); set({ s: "failed", msg: `ใช้เครื่องนี้ไม่ได้: ${e instanceof StepError ? `${e.step.replace(/\s*\([^)]*\)/g, "")} — ${thaiReason(e)}` : thaiReason(e)} · กดเปลี่ยนเครื่องพิมพ์เพื่อเลือกใหม่` }); })
      .finally(() => { lock.current = false; });
  }, [bt.s]);
  const press = useCallback(async () => {
    if (st === "failed") { setSt("drawing"); setTries((n) => n + 1); return; }
    if (direct) { printDirect(); return; }
    if (!file || !url) return;
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch (e) {
      if ((e as { name?: string }).name === "AbortError") return; // the sheet was closed: nothing to say
    }
    setFallback(true); // cannot share a file here: show the picture to save by long-press
  }, [st, file, url, direct, printDirect]);
  // the P key on the done screen = this button (BoothPos sends the event); a held key and two taps at once still make one job
  const pressRef = useRef(press);
  useEffect(() => { pressRef.current = press; }, [press]);
  useEffect(() => {
    const on = () => { const b = btnRef.current; if (b && !b.disabled) void pressRef.current(); };
    window.addEventListener("pos-print-bill", on);
    return () => window.removeEventListener("pos-print-bill", on);
  }, []);
  // "พิมพ์สำเร็จ" pops up at the top for a moment, away from the sell-next button, and needs no tap to close
  const [toast, setToast] = useState("");
  useEffect(() => {
    const first = direct && bt.s === "sent" ? bt.msg.split(" (")[0] : "";
    const t0 = setTimeout(() => setToast(first), 0), t1 = first ? setTimeout(() => setToast(""), 3200) : undefined; // any other state closes it at once
    return () => { clearTimeout(t0); if (t1) clearTimeout(t1); };
  }, [bt.s, bt.msg, direct]);
  const label = st === "drawing" ? "กำลังเตรียมบิล…" : st === "failed" ? "เตรียมบิลไม่สำเร็จ · ลองอีกครั้ง" : direct ? (bt.s === "busy" ? "กำลังพิมพ์…" : bt.s === "sent" ? "พิมพ์อีกครั้ง" : bt.s === "failed" ? "ลองพิมพ์อีกครั้ง" : "พิมพ์บิล") : "พิมพ์บิล";
  return (
    <div className="mt-6 max-sm:mt-auto lg:mt-10">
      {direct && bt.msg && <p role="status" className={`mt-2 text-sm font-semibold leading-normal ${bt.s === "failed" ? "text-chili-deep" : "text-ink-soft"}`}>{bt.s === "sent" ? "✓ " : ""}{bt.msg}</p>}
      {direct && bt.s !== "busy" && (bt.msg || btInfo().known) && <button type="button" className="btn mt-2 w-full whitespace-nowrap" onClick={changePrinter}>เปลี่ยนเครื่องพิมพ์</button>}
      {/* the old receipt page is the spare way: when there is no Bluetooth here, or the print did not work */}
      {!off && (!direct || bt.s === "failed") && <a className="btn mt-2 w-full whitespace-nowrap" href={`/receipt/${orderId}?print=1`} target="_blank" rel="noopener">พิมพ์จากหน้าใบเสร็จ (ทางสำรอง)</a>}
      {fallback && url && (
        <div className="mt-3 rounded-2xl bg-paper-deep p-3" role="status">
          <p className="text-sm leading-normal text-ink-soft">เครื่องนี้แชร์ไฟล์ตรงๆ ไม่ได้ กดค้างที่รูป แล้วเลือกบันทึกหรือแชร์ไปแอปเครื่องพิมพ์</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="บิลที่จะพิมพ์" className="mx-auto mt-2 max-h-64 w-auto bg-white" />
          <button type="button" className="btn mt-2 w-full" onClick={() => setFallback(false)}>ปิดรูป</button>
        </div>
      )}
      {/* print and sell-next share one row, stuck to the bottom of the screen on a phone so "ขายต่อ" can never fall off it */}
      <div className="relative mt-3 flex gap-3 max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-1 max-sm:bg-paper max-sm:px-1 max-sm:pb-1 max-sm:pt-2">
        {/* sits in the free space just above the button: never over the title, never over "ขายต่อ" */}
        {toast && <div role="status" aria-live="polite" className="pointer-events-none absolute inset-x-0 bottom-full z-10 mb-1.5 flex justify-center"><span className="float-in inline-flex items-center gap-1.5 rounded-xl bg-ink px-3.5 py-1.5 text-sm font-bold text-paper shadow-md"><IconCheck width={16} height={16} aria-hidden="true" />{toast}</span></div>}
        <button ref={btnRef} type="button" className="btn btn-lg min-w-0 flex-1 !px-2 text-center leading-tight" onClick={press} disabled={st === "drawing" || (direct && bt.s === "busy")} aria-busy={st === "drawing" || bt.s === "busy"}>
          <IconPrint width={20} height={20} aria-hidden="true" />
        {label}
          <kbd aria-hidden="true" className="ml-2 hidden rounded-md bg-paper-deep px-1.5 text-xs font-semibold text-ink-soft lg:inline">P</kbd>
      </button>
        {children}
      </div>
    </div>
  );
}
