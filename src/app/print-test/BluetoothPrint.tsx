"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { renderBoothReceipt } from "@/lib/print/booth/render";
import { boothTextJob, thaiTestJob } from "@/lib/print/booth/text";
import { bitmapFromPng, chunks, escposJob } from "@/lib/print/escpos";
import type { Length } from "@/lib/print/sample";

/* Web Bluetooth is not in the TypeScript lib: only what is used here. */
type Char = { uuid: string; properties: { write: boolean; writeWithoutResponse: boolean }; writeValue(v: BufferSource): Promise<void>; writeValueWithoutResponse?(v: BufferSource): Promise<void> };
type Service = { uuid: string; getCharacteristics(): Promise<Char[]> };
type Gatt = { connected: boolean; connect(): Promise<Gatt>; disconnect(): void; getPrimaryServices(): Promise<Service[]> };
type Dev = { name?: string; gatt?: Gatt; addEventListener(t: string, f: () => void): void };
type Bt = { requestDevice(o: { acceptAllDevices: true; optionalServices: string[] }): Promise<Dev> };

/** Services that cheap thermal printers are known to use (the browser only lets the page see services listed here). */
const SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb", "0000ff00-0000-1000-8000-00805f9b34fb", "0000fff0-0000-1000-8000-00805f9b34fb", "0000ffe0-0000-1000-8000-00805f9b34fb",
  "0000ae00-0000-1000-8000-00805f9b34fb", "0000ff12-0000-1000-8000-00805f9b34fb", "0000fee7-0000-1000-8000-00805f9b34fb", "0000ffb0-0000-1000-8000-00805f9b34fb",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2", "49535343-fe7d-4ae5-8fa9-9fafd205e455", "00001101-0000-1000-8000-00805f9b34fb", "0000180a-0000-1000-8000-00805f9b34fb",
  "bef8d6c9-9c21-4c9e-b632-bd58c1009f9f", "6e400001-b5a3-f393-e0a9-e50e24dcca9e", "0000fe59-0000-1000-8000-00805f9b34fb", "0000ff10-0000-1000-8000-00805f9b34fb",
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const short = (u: string) => (u.endsWith("-0000-1000-8000-00805f9b34fb") ? u.slice(4, 8) : u);

class StepError extends Error { constructor(public step: string, e: unknown) { super(e instanceof Error ? e.message : String(e)); } }

export function BluetoothPrint() {
  const supported = useSyncExternalStore(() => () => {}, () => "bluetooth" in navigator, () => null); // null while the server draws it
  const [len, setLen] = useState<Length>("short");
  const [chunk, setChunk] = useState(100);
  const [delay, setDelay] = useState(20);
  const [band, setBand] = useState(64);
  const [feed, setFeed] = useState(4);
  const [noResp, setNoResp] = useState(true);
  const [mode, setMode] = useState<"image" | "text" | "test">("image");
  const [codePage, setCodePage] = useState(30);
  const [marksCol, setMarksCol] = useState(false);
  const [times, setTimes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [err, setErr] = useState("");
  const [found, setFound] = useState<string[]>([]);
  const [devName, setDevName] = useState("");
  const [result, setResult] = useState("");
  const dev = useRef<Dev | null>(null);
  const ch = useRef<Char | null>(null);

  const connect = async (choose: boolean) => {
    const bt = (navigator as unknown as { bluetooth: Bt }).bluetooth;
    if (choose || !dev.current) {
      setStep("1/5 เลือกเครื่องพิมพ์");
      try { dev.current = await bt.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES }); } catch (e) { throw new StepError("เลือกเครื่องพิมพ์ (ปิดหน้าต่างเลือก หรือเบราว์เซอร์ไม่ให้ใช้บลูทูธ)", e); }
      ch.current = null;
      dev.current.addEventListener("gattserverdisconnected", () => { ch.current = null; });
      setDevName(dev.current.name ?? "(ไม่มีชื่อ)");
    }
    if (ch.current && dev.current.gatt?.connected) return ch.current;
    setStep("2/5 เชื่อมต่อ");
    let gatt: Gatt;
    try { gatt = await dev.current.gatt!.connect(); } catch (e) { throw new StepError("เชื่อมต่อเครื่อง (เครื่องปิดอยู่ ไกลเกินไป หรือแอปอื่นต่ออยู่)", e); }
    setStep("3/5 หา service");
    let services: Service[];
    try { services = await gatt.getPrimaryServices(); } catch (e) { throw new StepError("หา service ของเครื่อง", e); }
    if (!services.length) throw new StepError("หา service ของเครื่อง", "ไม่เจอ service ที่อยู่ในรายการที่ลอง (ส่งภาพหน้าจอมาให้ผม)");
    setStep("4/5 หา characteristic ที่เขียนได้");
    const lines: string[] = [];
    let pick: Char | null = null;
    for (const s of services) {
      let cs: Char[] = [];
      try { cs = await s.getCharacteristics(); } catch (e) { lines.push(`service ${short(s.uuid)}: อ่าน characteristic ไม่ได้ (${e instanceof Error ? e.message : e})`); continue; }
      for (const c of cs) {
        const p = [c.properties.write ? "write" : "", c.properties.writeWithoutResponse ? "writeWithoutResponse" : ""].filter(Boolean).join("+") || "อ่านอย่างเดียว/แจ้งเตือน";
        lines.push(`service ${s.uuid} → characteristic ${c.uuid} [${p}]`);
        if (!pick && (c.properties.write || c.properties.writeWithoutResponse)) pick = c;
      }
    }
    setFound(lines);
    if (!pick) throw new StepError("หา characteristic ที่เขียนได้", "ไม่มีตัวที่เขียนได้ (ดูรายการ UUID ด้านล่าง แล้วส่งภาพหน้าจอมาให้ผม)");
    ch.current = pick;
    return pick;
  };

  const run = async (choose: boolean) => {
    if (busy) return;
    setBusy(true); setErr(""); setResult("");
    const t0 = performance.now();
    try {
      setStep("0/5 วาดบิล");
      let job: Uint8Array;
      try {
        const to = { codePage, marksTakeColumn: marksCol, feed };
        job = mode === "text" ? boothTextJob(len, to) : mode === "test" ? thaiTestJob(to) : escposJob(await bitmapFromPng(await renderBoothReceipt(len)), { band, feed });
      } catch (e) { throw new StepError(mode === "image" ? "วาดบิลเป็นรูป" : "สร้างข้อมูลตัวหนังสือ", e); }
      const c = await connect(choose);
      const parts = chunks(job, chunk);
      const wantNoResp = noResp && !!c.properties.writeWithoutResponse && !!c.writeValueWithoutResponse;
      for (let i = 0; i < parts.length; i++) {
        setStep(`5/5 ส่งข้อมูล ${i + 1}/${parts.length}`);
        try { await (wantNoResp ? c.writeValueWithoutResponse!(parts[i] as BufferSource) : c.writeValue(parts[i] as BufferSource)); } catch (e) { throw new StepError(`ส่งข้อมูลก้อนที่ ${i + 1} จาก ${parts.length} (ถ้าหลุดกลางทาง ลองลดขนาดก้อนหรือเพิ่มหน่วงเวลา)`, e); }
        if (delay) await sleep(delay);
      }
      setStep("");
      const secs = ((performance.now() - t0) / 1000).toFixed(1);
      setTimes((t) => ({ ...t, [`${mode === "image" ? "รูป" : mode === "text" ? "ตัวหนังสือ" : "ใบทดสอบไทย"}${mode === "test" ? "" : ` · บิล${len === "short" ? "สั้น" : "ยาว"}`}`]: `${job.length.toLocaleString()} ไบต์ · ${secs} วินาที` }));
      setResult(`ส่งครบ ${parts.length} ก้อน (${job.length.toLocaleString()} ไบต์) ใช้เวลา ${((performance.now() - t0) / 1000).toFixed(1)} วินาที · ${wantNoResp ? "writeWithoutResponse" : "write"} · ก้อนละ ${chunk} ไบต์ · หน่วง ${delay} มิลลิวินาที`);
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
          <select className={sel} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}><option value="image">รูป (GS v 0)</option><option value="text">ตัวหนังสือ ESC/POS (เร็ว)</option><option value="test">ใบทดสอบสระ/วรรณยุกต์ (ตัวหนังสือ)</option></select>
        </label>
        {mode !== "image" && <>
          <label className="text-sm font-semibold">code page (ESC t n)
            <select className={sel} value={codePage} onChange={(e) => setCodePage(Number(e.target.value))}>{[[30, "30 = PC874 ไทย"], [20, "20"], [21, "21"], [26, "26"], [255, "255"], [-1, "ไม่ส่งคำสั่ง"]].map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select>
          </label>
          <label className="flex items-end gap-2 pb-3 text-sm font-semibold"><input type="checkbox" className="h-5 w-5" checked={marksCol} onChange={(e) => setMarksCol(e.target.checked)} />นับสระบน/วรรณยุกต์เป็นช่อง</label>
        </>}
        <label className="text-sm font-semibold">บิล
          <select className={sel} value={len} onChange={(e) => setLen(e.target.value as Length)}><option value="short">สั้น</option><option value="long">ยาว</option></select>
        </label>
        <label className="text-sm font-semibold">เลื่อนกระดาษท้ายบิล
          <select className={sel} value={feed} onChange={(e) => setFeed(Number(e.target.value))}>{[2, 3, 4, 6, 8, 12].map((n) => <option key={n} value={n}>{n} บรรทัด</option>)}</select>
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
