// The restaurant's table QR slip for a 58 mm thermal printer (384 dots), as ESC/POS bytes. Shop code only: nothing here touches the booth files
// (the Thai text helpers are only read from them). Pure functions: no Bluetooth in here.
import QRCode from "qrcode";
import { cp874 } from "../booth/text";

export type SlipOpts = { codePage: number; marksTakeColumn: boolean; feed: number; /** "A" printer's own QR command (fast, not every printer has it) · "B" the QR as a picture */ qr: "A" | "B" };

const WIDTH = 384, QUIET = 4;
/** Thai marks that sit above or below a letter add no width on the paper. */
const MARK = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/;
const cols = (s: string, marks: boolean) => { let n = 0; for (const c of s) if (marks || !MARK.test(c)) n++; return n; };

/** A table name cut into lines of at most `max` columns (it is printed twice as wide, so 16 of the 32). */
export function wrapName(name: string, max: number, marks: boolean): string[] {
  const out: string[] = [];
  let cur = "";
  for (const { segment } of new Intl.Segmenter("th", { granularity: "word" }).segment(name.trim())) {
    if (cols(cur + segment, marks) <= max) { cur += segment; continue; }
    if (cur.trim()) out.push(cur.trimEnd());
    cur = "";
    let w = segment.trimStart();
    while (cols(w, marks) > max) { // one word longer than a line: cut it
      let k = 0, n = 0;
      for (const c of w) { const add = MARK.test(c) && !marks ? 0 : 1; if (n + add > max) break; n += add; k += c.length; }
      out.push(w.slice(0, k)); w = w.slice(k);
    }
    cur = w;
  }
  if (cur.trim()) out.push(cur.trimEnd());
  return out.length ? out : [""];
}

export type Matrix = { size: number; dark: (x: number, y: number) => boolean };
export function qrMatrix(text: string): Matrix {
  const q = QRCode.create(text, { errorCorrectionLevel: "M" });
  const { size, data } = q.modules;
  return { size, dark: (x, y) => data[y * size + x] === 1 };
}

/** Variant A: the printer draws the QR itself (GS ( k, model 2, level M). Needs the data under 120 bytes, which a table link always is. */
export function qrCommand(text: string, moduleDots = 8): number[] {
  const d = [...new TextEncoder().encode(text)], n = d.length + 3;
  if (d.length > 119) throw new Error("link too long for the printer's QR command");
  return [
    0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00, // model 2
    0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, moduleDots, // module size
    0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31, // error correction M
    0x1d, 0x28, 0x6b, n & 255, n >> 8, 0x31, 0x50, 0x30, ...d, // store
    0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30, // print
  ];
}

/** Variant B: the QR as a picture (GS v 0), the way the booth prints its logo. `moduleDots` is 8, or 7 for a long link (37 modules) so it still fits 384. */
export function qrRaster(text: string): { bytes: number[]; width: number; moduleDots: number } {
  const m = qrMatrix(text);
  const moduleDots = Math.max(1, Math.min(8, Math.floor((WIDTH - 2 * QUIET) / m.size)));
  const w = m.size * moduleDots + 2 * QUIET, h = w, wb = Math.ceil(w / 8);
  const rows = new Uint8Array(wb * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const mx = Math.floor((x - QUIET) / moduleDots), my = Math.floor((y - QUIET) / moduleDots);
    if (x >= QUIET && y >= QUIET && mx < m.size && my < m.size && m.dark(mx, my)) rows[y * wb + (x >> 3)] |= 0x80 >> (x & 7);
  }
  const out: number[] = [];
  for (let y = 0; y < h; y += 96) { // bands, so no printer has to swallow one huge command
    const n = Math.min(96, h - y);
    out.push(0x1d, 0x76, 0x30, 0, wb & 255, wb >> 8, n & 255, n >> 8);
    for (const b of rows.subarray(y * wb, (y + n) * wb)) out.push(b);
  }
  return { bytes: out, width: w, moduleDots };
}

const SZ = (w: number, h: number) => ((w - 1) << 4) | (h - 1);
const line = (b: number[], s: string, o: { w?: number; h?: number; bold?: boolean } = {}) => {
  if (o.w || o.h) b.push(0x1d, 0x21, SZ(o.w ?? 1, o.h ?? 1));
  if (o.bold) b.push(0x1b, 0x45, 1);
  b.push(...cp874(s), 0x0a);
  if (o.w || o.h) b.push(0x1d, 0x21, 0);
  if (o.bold) b.push(0x1b, 0x45, 0);
};
const start = (o: SlipOpts) => { const b: number[] = [0x1b, 0x40]; if (o.codePage >= 0) b.push(0x1b, 0x74, o.codePage); b.push(0x1b, 0x32, 0x1b, 0x61, 1); return b; };
const end = (b: number[], o: SlipOpts) => { b.push(0x1b, 0x61, 0, 0x1b, 0x64, Math.max(0, Math.min(255, o.feed))); return new Uint8Array(b); };
const qrPart = (b: number[], url: string, mode: "A" | "B") => { b.push(...(mode === "A" ? qrCommand(url) : qrRaster(url).bytes), 0x0a); };

/** "19:42" in Thai time, whatever the phone's own clock zone. */
export function clock(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok" }).format(new Date(iso));
}

/** The slip: table name (big), QR, "scan to order", when it opened. Nothing else, so it comes out fast and costs little paper. */
export function tableSlip(s: { tableName: string; url: string; openedAt: string }, o: SlipOpts): Uint8Array {
  const b = start(o);
  for (const l of wrapName(s.tableName, 16, o.marksTakeColumn)) line(b, l, { w: 2, h: 2, bold: true });
  b.push(0x0a);
  qrPart(b, s.url, o.qr);
  line(b, "สแกนสั่งอาหาร", { h: 2, bold: true });
  line(b, `เปิด ${clock(s.openedAt)} ใช้ได้จนปิดโต๊ะ`);
  return end(b, o);
}

/** One short test slip holding both QR ways, marked A and B: scan both, keep the one that works. */
export function testSlip(url: string, o: SlipOpts): Uint8Array {
  const b = start(o);
  line(b, "ทดสอบ QR", { bold: true });
  line(b, "A", { w: 2, h: 2, bold: true });
  b.push(0x0a); // a blank line between the letter and its QR
  qrPart(b, url, "A");
  line(b, "B", { w: 2, h: 2, bold: true });
  b.push(0x0a);
  qrPart(b, url, "B");
  return end(b, { ...o, feed: Math.min(o.feed, 3) });
}

/** Which printer is this: one short line. */
export function nameSlip(name: string, o: SlipOpts): Uint8Array {
  const b = start(o);
  line(b, name.slice(0, 32), { h: 2, bold: true });
  return end(b, { ...o, feed: Math.min(o.feed, 3) });
}
