// Web Bluetooth link to a cheap thermal printer (Bluefy on iPhone, Chrome on Android). One connection per page, shared by the test page and the booth.

type Char = {
  uuid: string; properties: { write: boolean; writeWithoutResponse: boolean; notify?: boolean; indicate?: boolean };
  writeValue(v: BufferSource): Promise<void>; writeValueWithoutResponse?(v: BufferSource): Promise<void>;
  startNotifications?(): Promise<unknown>; stopNotifications?(): Promise<unknown>;
  addEventListener?(t: string, f: (e: Event) => void): void; removeEventListener?(t: string, f: (e: Event) => void): void;
  value?: DataView | null;
};
type Service = { uuid: string; getCharacteristics(): Promise<Char[]> };
type Gatt = { connected: boolean; connect(): Promise<Gatt>; disconnect(): void; getPrimaryServices(): Promise<Service[]> };
type Dev = { name?: string; gatt?: Gatt; addEventListener(t: string, f: () => void): void };
type Bt = { requestDevice(o: { acceptAllDevices: true; optionalServices: string[] }): Promise<Dev> };

/** Services that cheap thermal printers are known to use (the browser only lets the page see services listed here). */
export const SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb", "0000ff00-0000-1000-8000-00805f9b34fb", "0000fff0-0000-1000-8000-00805f9b34fb", "0000ffe0-0000-1000-8000-00805f9b34fb",
  "0000ae00-0000-1000-8000-00805f9b34fb", "0000ff12-0000-1000-8000-00805f9b34fb", "0000fee7-0000-1000-8000-00805f9b34fb", "0000ffb0-0000-1000-8000-00805f9b34fb",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2", "49535343-fe7d-4ae5-8fa9-9fafd205e455", "00001101-0000-1000-8000-00805f9b34fb", "0000180a-0000-1000-8000-00805f9b34fb",
  "bef8d6c9-9c21-4c9e-b632-bd58c1009f9f", "6e400001-b5a3-f393-e0a9-e50e24dcca9e", "0000fe59-0000-1000-8000-00805f9b34fb", "0000ff10-0000-1000-8000-00805f9b34fb",
];

export class StepError extends Error { constructor(public step: string, e: unknown) { super(e instanceof Error ? e.message : String(e)); } }
export const btSupported = () => typeof navigator !== "undefined" && "bluetooth" in navigator;

export type SendSettings = { chunk: number; delay: number; noResp: boolean };
export const DEFAULT_SEND: SendSettings = { chunk: 100, delay: 20, noResp: true };
const KEY = "pos-bt-settings";
/** What the test page last used and worked with: the booth uses the same. */
export function savedSend(): SendSettings & { codePage: number; marksCol: boolean; feed: number } {
  try { return { ...DEFAULT_SEND, codePage: 30, marksCol: false, feed: 3, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return { ...DEFAULT_SEND, codePage: 30, marksCol: false, feed: 3 }; }
}
export function saveSend(s: object) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } }

const st: { dev: Dev | null; ch: Char | null; notify: Char | null; name: string; found: string[] } = { dev: null, ch: null, notify: null, name: "", found: [] };
/** Still connected to the printer? (false after it dropped the link) */
export const btConnected = () => !!st.dev?.gatt?.connected;
export const btInfo = () => ({ name: st.name, found: st.found, known: !!st.dev, notify: st.notify?.uuid ?? "" });
const short = (u: string) => (u.endsWith("-0000-1000-8000-00805f9b34fb") ? u.slice(4, 8) : u);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const T_CONNECT = 15000, T_CHUNK = 8000;
/** Gives up on one step that never answers (printer off or out of range) so the button comes back; each step has its own limit, a long bill that keeps moving is never cut. */
function limit<T>(p: Promise<T>, ms: number, what: string, giveUp: () => void): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  const stop = new Promise<never>((_, no) => { t = setTimeout(() => { giveUp(); no(new Error(`ไม่มีการตอบกลับจากเครื่องพิมพ์ภายใน ${ms / 1000} วินาที (${what})`)); }, ms); });
  return Promise.race([p, stop]).finally(() => clearTimeout(t));
}
/** A short Thai reason for the booth screen: never the browser's English text. */
export function thaiReason(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e), n = (e as { name?: string })?.name ?? "";
  if (/[\u0E00-\u0E7F]/.test(m)) return m; // already Thai (our own timeout text)
  if (n === "NotFoundError" || /cancel|chooser|no device/i.test(m)) return "ไม่ได้เลือกเครื่องพิมพ์";
  if (n === "SecurityError" || n === "NotAllowedError") return "เบราว์เซอร์ไม่อนุญาตให้ใช้บลูทูธ";
  if (n === "NetworkError" || /disconnect|GATT|not connected/i.test(m)) return "เครื่องพิมพ์หลุดการเชื่อมต่อ";
  return "เครื่องพิมพ์ไม่ตอบ";
}
/** Drop the link and forget the characteristic so the next print starts clean. */
function dropLink() { st.ch = null; st.notify = null; try { st.dev?.gatt?.disconnect(); } catch { /* already gone */ } }

/** Let go of the printer in use (cut the link first) so the next print opens the chooser again. */
export function btForget() { dropLink(); st.dev = null; st.name = ""; st.found = []; }

/** Finds the printer (asks the person only when `choose` or none was picked yet) and returns a characteristic that can be written. */
export async function btConnect(choose: boolean, onStep: (s: string) => void = () => {}): Promise<Char> {
  const bt = (navigator as unknown as { bluetooth: Bt }).bluetooth;
  if (choose || !st.dev) {
    onStep("เลือกเครื่องพิมพ์");
    try { st.dev = await bt.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES }); } catch (e) { throw new StepError("เลือกเครื่องพิมพ์ (ปิดหน้าต่างเลือก หรือเบราว์เซอร์ไม่ให้ใช้บลูทูธ)", e); }
    st.ch = null;
    st.dev.addEventListener("gattserverdisconnected", () => { st.ch = null; st.notify = null; });
    st.name = st.dev.name ?? "(ไม่มีชื่อ)";
  }
  if (st.ch && st.dev!.gatt?.connected) return st.ch;
  onStep("เชื่อมต่อ");
  let gatt: Gatt;
  try { gatt = await limit(st.dev!.gatt!.connect(), T_CONNECT, "เชื่อมต่อ", dropLink); } catch (e) { throw new StepError("เชื่อมต่อเครื่อง (เครื่องปิดอยู่ ไกลเกินไป หรือแอปอื่นต่ออยู่)", e); }
  onStep("หา service");
  let services: Service[];
  try { services = await limit(gatt.getPrimaryServices(), T_CONNECT, "หา service", dropLink); } catch (e) { throw new StepError("หา service ของเครื่อง", e); }
  if (!services.length) throw new StepError("หา service ของเครื่อง", "ไม่เจอ service ที่อยู่ในรายการที่ลอง (ส่งภาพหน้าจอมาให้ผม)");
  onStep("หา characteristic ที่เขียนได้");
  const lines: string[] = [];
  let pick: Char | null = null, pickSvc = -1;
  const notifiers: { c: Char; svc: number }[] = [];
  for (const [si, s] of services.entries()) {
    let cs: Char[] = [];
    try { cs = await limit(s.getCharacteristics(), T_CONNECT, "หา characteristic", dropLink); } catch (e) { lines.push(`service ${short(s.uuid)}: อ่าน characteristic ไม่ได้ (${e instanceof Error ? e.message : e})`); continue; }
    for (const c of cs) {
      const p = [c.properties.write ? "write" : "", c.properties.writeWithoutResponse ? "writeWithoutResponse" : ""].filter(Boolean).join("+") || "อ่านอย่างเดียว/แจ้งเตือน";
      lines.push(`service ${s.uuid} → characteristic ${c.uuid} [${p}]`);
      if (!pick && (c.properties.write || c.properties.writeWithoutResponse)) { pick = c; pickSvc = si; }
      if (c.properties.notify || c.properties.indicate) notifiers.push({ c, svc: si });
    }
  }
  st.found = lines;
  if (!pick) throw new StepError("หา characteristic ที่เขียนได้", "ไม่มีตัวที่เขียนได้ (ดูรายการ UUID แล้วส่งภาพหน้าจอมาให้ผม)");
  st.ch = pick;
  st.notify = (notifiers.find((x) => x.svc === pickSvc) ?? notifiers[0])?.c ?? null; // the same service first: that is where a printer answers
  return pick;
}

/** Writes the bytes in small chunks. Returns what was used, for the report. */
export async function btWrite(c: Char, data: Uint8Array, s: SendSettings, onStep: (t: string) => void = () => {}) {
  const wantNoResp = s.noResp && !!c.properties.writeWithoutResponse && !!c.writeValueWithoutResponse;
  const n = Math.ceil(data.length / s.chunk);
  for (let i = 0; i < n; i++) {
    onStep(`ส่งข้อมูล ${i + 1}/${n}`);
    const part = data.slice(i * s.chunk, (i + 1) * s.chunk) as BufferSource; // a copy with its own buffer, never a view into the whole job
    try { await limit(Promise.resolve(wantNoResp ? c.writeValueWithoutResponse!(part) : c.writeValue(part)), T_CHUNK, "ส่งข้อมูล", dropLink); } catch (e) { throw new StepError(`ส่งข้อมูลก้อนที่ ${i + 1} จาก ${n} (ถ้าหลุดกลางทาง ลองลดขนาดก้อนหรือเพิ่มหน่วงเวลา)`, e); }
    if (s.delay) await sleep(s.delay);
  }
  return { chunks: n, bytes: data.length, mode: wantNoResp ? "writeWithoutResponse" : "write" };
}

/** One print job at a time: a second tap waits for the first instead of mixing its bytes into it. */
let chain: Promise<unknown> = Promise.resolve();
export function btQueue<T>(fn: () => Promise<T>): Promise<T> {
  const r = chain.then(fn, fn);
  chain = r.catch(() => {});
  return r;
}

// ---- asking the printer how it is (ESC/POS DLE EOT n): prints nothing, the answer is one byte over a notify characteristic ----

const FLAG = "pos-bt-status";
/** Set only after the test page got a real answer from this printer: the booth asks for status only then. */
export const statusWorks = () => { try { return localStorage.getItem(FLAG) === "1"; } catch { return false; } };
export function setStatusWorks(on: boolean) { try { if (on) localStorage.setItem(FLAG, "1"); else localStorage.removeItem(FLAG); } catch { /* private mode */ } }

/** One real-time status request. Never waits longer than `ms` for the answer and always cleans up. bytes is null when the printer stayed silent. */
export async function btStatus(c: Char, n: 1 | 2 | 3 | 4, ms = 600): Promise<{ bytes: number[] | null; why: string }> {
  const nf = st.notify;
  if (!nf || !nf.startNotifications || !nf.addEventListener) return { bytes: null, why: "เครื่องนี้ไม่มีช่องส่งสถานะกลับ" };
  const got: number[] = [];
  const on = () => { const v = nf.value; if (v) for (let i = 0; i < v.byteLength; i++) got.push(v.getUint8(i)); };
  try {
    await limit(Promise.resolve(nf.startNotifications()), 3000, "เปิดช่องสถานะ", () => {});
    nf.addEventListener("characteristicvaluechanged", on);
    const cmd = new Uint8Array([0x10, 0x04, n]);
    await limit(Promise.resolve(c.properties.writeWithoutResponse && c.writeValueWithoutResponse ? c.writeValueWithoutResponse(cmd) : c.writeValue(cmd)), 3000, "ถามสถานะ", () => {});
    const t0 = Date.now();
    while (!got.length && Date.now() - t0 < ms) await sleep(30);
  } catch (e) {
    return { bytes: null, why: thaiReason(e) };
  } finally {
    nf.removeEventListener?.("characteristicvaluechanged", on);
    try { await nf.stopNotifications?.(); } catch { /* link already gone */ }
  }
  return got.length ? { bytes: got.slice(0, 16), why: "" } : { bytes: null, why: "เครื่องไม่ตอบสถานะ" };
}

export type StatusRead = { valid: boolean; ok: boolean; lines: string[]; problem: "paper" | "nearend" | "cover" | "error" | null };
/** A real DLE EOT answer: bit 0 = 0, bit 1 = 1, bit 4 = 1, bit 7 = 0. Anything else is not an answer to read (some printers send their own bytes, e.g. 0x31). */
export const isStatusByte = (b: number) => (b & 0x93) === 0x12;
/** What one status byte means (DLE EOT 1..4). Bits that are always 0 or 1 by the standard are not read. */
export function decodeStatus(n: 1 | 2 | 3 | 4, b: number): StatusRead {
  if (!isStatusByte(b)) return { valid: false, ok: false, lines: ["ตอบไม่ตรงมาตรฐาน อ่านความหมายไม่ได้"], problem: null };
  const lines: string[] = []; let problem: StatusRead["problem"] = null;
  const set = (m: number) => (b & m) !== 0;
  if (n === 1) { lines.push(set(0x08) ? "เครื่องออฟไลน์" : "เครื่องพร้อม (ออนไลน์)"); if (set(0x08)) problem = "error"; }
  if (n === 2) {
    lines.push(set(0x04) ? "ฝาเครื่องเปิดอยู่" : "ฝาเครื่องปิดอยู่"); if (set(0x04)) problem = "cover";
    if (set(0x08)) lines.push("กำลังเลื่อนกระดาษด้วยปุ่ม");
    if (set(0x20)) { lines.push("หยุดพิมพ์เพราะกระดาษหมด"); problem = "paper"; }
    if (set(0x40)) { lines.push("มีข้อผิดพลาดของเครื่อง"); problem ??= "error"; }
  }
  if (n === 3) {
    if (set(0x04)) lines.push("กลไกขัดข้อง"); if (set(0x08)) lines.push("ใบมีดตัดขัดข้อง"); if (set(0x20)) lines.push("ข้อผิดพลาดที่แก้เองไม่ได้"); if (set(0x40)) lines.push("ข้อผิดพลาดที่อาจกู้ได้ (เช่น หัวพิมพ์ร้อน)");
    if (!(b & 0x6c)) lines.push("ไม่มีข้อผิดพลาด"); else problem = "error";
  }
  if (n === 4) {
    if (set(0x60)) { lines.push("กระดาษหมด"); problem = "paper"; }
    else if (set(0x0c)) { lines.push("กระดาษใกล้หมด"); problem = "nearend"; }
    else lines.push("มีกระดาษ");
  }
  return { valid: true, ok: !problem, lines, problem };
}
