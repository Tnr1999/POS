"use client";

import { useState, useSyncExternalStore } from "react";
import { renderBoothReceipt } from "@/lib/print/booth/render";
import { boothTextJob, logoTestParts, thaiTestJob } from "@/lib/print/booth/text";
import { bitmapFromPng, escposJob } from "@/lib/print/escpos";
import type { Length } from "@/lib/print/sample";

import { StepError, btConnect, btConnected, btInfo, btQueue, btSupported, btWrite, saveSend } from "@/lib/print/bluetooth";

/** Pacing of the short logo test: how big and how fast, with or without waiting for the printer's answer. */
const PRESET = {
  fast: { label: "เร็ว", chunk: 100, delay: 5, noResp: true, band: 176 },
  mid: { label: "กลาง", chunk: 100, delay: 20, noResp: true, band: 64 },
  slow: { label: "ช้า (รอตอบ)", chunk: 60, delay: 40, noResp: false, band: 32 },
} as const;

export function BluetoothPrint() {
  const supported = useSyncExternalStore(() => () => {}, () => btSupported(), () => null); // null while the server draws it
  const [len, setLen] = useState<Length>("short");
  const [chunk, setChunk] = useState(100);
  const [delay, setDelay] = useState(20);
  const [band, setBand] = useState(64);
  const [feed, setFeed] = useState(3);
  const [noResp, setNoResp] = useState(true);
  const [mode, setMode] = useState<"image" | "text" | "test" | "logotest">("image");
  const [codePage, setCodePage] = useState(30);
  const [marksCol, setMarksCol] = useState(false);
  const [logo, setLogo] = useState(true);
  const [logoFull, setLogoFull] = useState(true);
  const [logoOnly, setLogoOnly] = useState(false);
  const [speed, setSpeed] = useState<"fast" | "mid" | "slow">("mid");
  const [times, setTimes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [err, setErr] = useState("");
  const [found, setFound] = useState<string[]>([]);
  const [devName, setDevName] = useState("");
  const [result, setResult] = useState("");

  const run = async (choose: boolean) => {
    if (busy) return;
    setBusy(true); setErr(""); setResult("");
    const t0 = performance.now();
    try {
      setStep("0/5 วาดบิล");
      let job: Uint8Array;
      try {
        const to = { codePage, marksTakeColumn: marksCol, feed, logo };
        if (mode === "logotest") { const lp = logoTestParts(to, PRESET[speed].band, logoFull, !logoOnly); job = new Uint8Array(lp.bands.reduce((n, x) => n + x.length, lp.text?.length ?? 0)); }
        else job = mode === "text" ? boothTextJob(len, to) : mode === "test" ? thaiTestJob(to) : escposJob(await bitmapFromPng(await renderBoothReceipt(len)), { band, feed });
      } catch (e) { throw new StepError(mode === "image" ? "วาดบิลเป็นรูป" : "สร้างข้อมูลตัวหนังสือ", e); }
      const send = { chunk, delay, noResp };
      const w = await btQueue(async () => {
        const c = await btConnect(choose, (x) => setStep(x)); setDevName(btInfo().name); setFound(btInfo().found);
        if (mode !== "logotest") return btWrite(c, job, send, (x) => setStep(x));
        // short logo test: full width = one continuous stream exactly like image mode; narrow = bands with pauses (the old way)
        const pr = PRESET[speed], lp = logoTestParts({ codePage, marksTakeColumn: marksCol, feed, logo: true }, pr.band, logoFull, !logoOnly);
        const where = (e: unknown, ranges: { name: string; from: number; to: number }[]) => {
          const m = e instanceof StepError ? /ก้อนที่ (\d+)/.exec(e.step) : null;
          const at = m ? (Number(m[1]) - 1) * pr.chunk : -1, hit = ranges.find((x) => at >= x.from && at < x.to);
          return new StepError(`${hit ? hit.name : "ส่งข้อมูล"}${e instanceof StepError ? ` — ${e.step}` : ""}`, e);
        };
        let chunks = 0, bytes = 0, how = "", off = 0;
        const ranges = [...lp.bands.map((x, i) => { const r0 = { name: `โลโก้ แถบที่ ${i + 1} จาก ${lp.bands.length}`, from: off, to: off + x.length }; off += x.length; return r0; }), ...(lp.text ? [{ name: "ข้อความ", from: off, to: off + lp.text.length }] : [])];
        if (logoFull) {
          const all = new Uint8Array(off + (lp.text?.length ?? 0)); let p0 = 0;
          for (const x of [...lp.bands, ...(lp.text ? [lp.text] : [])]) { all.set(x, p0); p0 += x.length; }
          try { const x = await btWrite(c, all, pr, (t) => setStep(t)); chunks = x.chunks; bytes = x.bytes; how = x.mode; } catch (e) { throw where(e, ranges); }
        } else {
          for (let i = 0; i < lp.bands.length; i++) {
            try { const x = await btWrite(c, lp.bands[i], pr, (t) => setStep(`โลโก้ แถบ ${i + 1}/${lp.bands.length} · ${t}`)); chunks += x.chunks; bytes += x.bytes; how = x.mode; } catch (e) { throw new StepError(`โลโก้ แถบที่ ${i + 1} จาก ${lp.bands.length} — ${e instanceof StepError ? e.step : "ส่งข้อมูล"}`, e); }
            await new Promise((ok) => setTimeout(ok, pr.delay * 3));
          }
          if (lp.text) { const x = await btWrite(c, lp.text, pr, (t) => setStep(`ข้อความ · ${t}`)); chunks += x.chunks; bytes += x.bytes; how = how || x.mode; }
        }
        setStep("รอดูว่าเครื่องตัดการเชื่อมต่อไหม");
        await new Promise((ok) => setTimeout(ok, 1500));
        if (!btConnected()) throw new StepError("หลังส่งครบแล้ว (เครื่องตัดการเชื่อมต่อหลังได้รับข้อมูลครบ)", "ส่งครบ " + chunks + " ก้อนแล้วแต่ลิงก์บลูทูธหลุดเอง");
        return { chunks, bytes, mode: how };
      });
      if (mode !== "logotest") saveSend({ ...send, codePage, marksCol, feed });
      setStep("");
      const secs = ((performance.now() - t0) / 1000).toFixed(1);
      setTimes((t) => ({ ...t, [`${mode === "image" ? "รูป" : mode === "text" ? (logo ? "ตัวหนังสือ+โลโก้" : "ตัวหนังสือ ไม่มีโลโก้") : mode === "logotest" ? `โลโก้ทดสอบ ${logoFull ? "เต็มกว้าง" : "แคบ"}${logoOnly ? " ไม่มีข้อความ" : ""} ${PRESET[speed].label}` : "ใบทดสอบไทย"}${mode === "test" || mode === "logotest" ? "" : ` · บิล${len === "short" ? "สั้น" : "ยาว"}`}`]: `${job.length.toLocaleString()} ไบต์ · ${secs} วินาที` }));
      setResult(`ส่งครบ ${w.chunks} ก้อน (${w.bytes.toLocaleString()} ไบต์) ใช้เวลา ${((performance.now() - t0) / 1000).toFixed(1)} วินาที · ${w.mode} · ก้อนละ ${mode === "logotest" ? PRESET[speed].chunk : chunk} ไบต์ · หน่วง ${mode === "logotest" ? PRESET[speed].delay : delay} มิลลิวินาที`);
    } catch (e) {
      const se = e instanceof StepError ? e : new StepError("ไม่ทราบ", e);
      setErr(`พลาดตอน: ${se.step} — ${se.message}`);
      setStep("");
    } finally { setBusy(false); }
  };

  const sel = "min-h-11 w-full rounded-xl bg-paper-deep px-3";
  return (
    <section className="mx-auto max-w-md px-4 pb-16">
      <hr className="my-8 border-line" />
      <h2 className="text-xl font-bold">พิมพ์ตรงผ่านบลูทูธ (ทดลอง)</h2>
      <p className="mt-1 text-ink-soft">ใช้บิลตัวอย่างบูธ 58 มม. ไม่บันทึกอะไร ต้องเปิดด้วยแอป <b>Bluefy</b> บน iPhone หรือ <b>Chrome บน Android</b> เท่านั้น (Safari และ Chrome บน iPhone ใช้ไม่ได้)</p>
      {supported === false && (
        <p role="alert" className="mt-3 rounded-xl bg-chili-wash p-3 font-semibold text-chili-deep">เบราว์เซอร์นี้ไม่รองรับบลูทูธบนเว็บ เปิดหน้านี้ด้วยแอป Bluefy (iPhone) หรือ Chrome (Android) แล้วลองใหม่</p>
      )}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="col-span-2 text-sm font-semibold">แบบที่ส่ง
          <select className={sel} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}><option value="image">รูป (GS v 0)</option><option value="text">ตัวหนังสือ ESC/POS (เร็ว)</option><option value="test">ใบทดสอบสระ/วรรณยุกต์ (ตัวหนังสือ)</option><option value="logotest">ใบทดสอบสั้น: โลโก้ + 1 บรรทัด (ประหยัดกระดาษ)</option></select>
        </label>
        {mode === "logotest" && <>
          <label className="col-span-2 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-5 w-5" checked={logoFull} onChange={(e) => setLogoFull(e.target.checked)} />เต็มความกว้าง 48 ไบต์ (เติมขอบขาว ไม่ใช้ ESC a ส่งต่อเนื่องเหมือนโหมดรูป)</label>
          <label className="col-span-2 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-5 w-5" checked={logoOnly} onChange={(e) => setLogoOnly(e.target.checked)} />ส่งโลโก้อย่างเดียว ไม่มีข้อความตามหลัง</label>
        </>}
        {mode === "logotest" && (
          <label className="col-span-2 text-sm font-semibold">ความเร็วที่ส่ง (ใช้แทนค่าก้อน/หน่วงด้านล่าง)
            <select className={sel} value={speed} onChange={(e) => setSpeed(e.target.value as typeof speed)}>{(Object.keys(PRESET) as (keyof typeof PRESET)[]).map((k) => <option key={k} value={k}>{PRESET[k].label} · ก้อน {PRESET[k].chunk} ไบต์ · หน่วง {PRESET[k].delay} มิลลิวินาที · แถบละ {PRESET[k].band} แถว{PRESET[k].noResp ? "" : " · รอตอบ"}</option>)}</select>
          </label>
        )}
        {mode !== "image" && <>
          <label className="text-sm font-semibold">code page (ESC t n)
            <select className={sel} value={codePage} onChange={(e) => setCodePage(Number(e.target.value))}>{[[30, "30 = PC874 ไทย"], [20, "20"], [21, "21"], [26, "26"], [255, "255"], [-1, "ไม่ส่งคำสั่ง"]].map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select>
          </label>
          {mode === "text" && <label className="col-span-2 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-5 w-5" checked={logo} onChange={(e) => setLogo(e.target.checked)} />มีโลโก้ที่หัวบิล (เพิ่มราว 3.9 KB)</label>}
          <label className="flex items-end gap-2 pb-3 text-sm font-semibold"><input type="checkbox" className="h-5 w-5" checked={marksCol} onChange={(e) => setMarksCol(e.target.checked)} />นับสระบน/วรรณยุกต์เป็นช่อง</label>
        </>}
        <label className="text-sm font-semibold">บิล
          <select className={sel} value={len} onChange={(e) => setLen(e.target.value as Length)}><option value="short">สั้น</option><option value="long">ยาว</option></select>
        </label>
        <label className="text-sm font-semibold">เลื่อนกระดาษท้ายบิล
          <select className={sel} value={feed} onChange={(e) => setFeed(Number(e.target.value))}>{[1, 2, 3, 4, 6, 8, 12].map((n) => <option key={n} value={n}>{n} บรรทัด</option>)}</select>
        </label>
        <label className="text-sm font-semibold">ขนาดก้อนที่ส่ง
          <select className={sel} value={chunk} onChange={(e) => setChunk(Number(e.target.value))}>{[20, 60, 100, 180, 244, 512].map((n) => <option key={n} value={n}>{n} ไบต์</option>)}</select>
        </label>
        <label className="text-sm font-semibold">หน่วงระหว่างก้อน
          <select className={sel} value={delay} onChange={(e) => setDelay(Number(e.target.value))}>{[0, 5, 10, 20, 40, 80].map((n) => <option key={n} value={n}>{n} มิลลิวินาที</option>)}</select>
        </label>
        <label className="text-sm font-semibold">แบ่งรูปเป็นแถบละ
          <select className={sel} value={band} onChange={(e) => setBand(Number(e.target.value))}>{[24, 32, 64, 128, 256].map((n) => <option key={n} value={n}>{n} แถว</option>)}</select>
        </label>
        <label className="flex items-end gap-2 pb-3 text-sm font-semibold"><input type="checkbox" className="h-5 w-5" checked={noResp} onChange={(e) => setNoResp(e.target.checked)} />ส่งแบบไม่รอตอบ (เร็วกว่า)</label>
      </div>
      <button type="button" className="btn btn-brand btn-lg mt-4 w-full whitespace-nowrap" onClick={() => void run(true)} disabled={busy || supported === false}>เลือกเครื่อง แล้วพิมพ์</button>
      <button type="button" className="btn btn-lg mt-2 w-full whitespace-nowrap" onClick={() => void run(false)} disabled={busy || supported === false || !devName}>พิมพ์ซ้ำ (เครื่องเดิม){devName ? ` · ${devName}` : ""}</button>
      {busy && step && <p role="status" className="mt-3 text-sm font-semibold text-ink-soft">{step}…</p>}
      {result && <p role="status" className="mt-3 rounded-xl bg-brand-wash p-3 font-semibold text-brand">{result}</p>}
      {Object.keys(times).length > 0 && (
        <table className="num mt-3 w-full text-sm"><caption className="text-left font-bold">เทียบเวลาที่ส่ง</caption><tbody>{Object.entries(times).map(([k, v]) => <tr key={k}><td className="py-1 pr-2">{k}</td><td className="text-right">{v}</td></tr>)}</tbody></table>
      )}
      {err && <p role="alert" className="mt-3 rounded-xl bg-chili-wash p-3 font-semibold text-chili-deep">{err}</p>}
      {found.length > 0 && (
        <div className="mt-4">
          <h3 className="font-bold">UUID ที่เจอในเครื่อง{devName ? ` ${devName}` : ""} (แคปหน้าจอส่งมาได้)</h3>
          <ul className="num mt-2 grid gap-1 break-all rounded-xl bg-paper-deep p-3 text-xs">{found.map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
      )}
    </section>
  );
}
