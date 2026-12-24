// Booth receipt as plain ESC/POS text (58 mm, font A = 32 columns), code page PC874 (Thai). Booth code only.
import { calc, moneyFmt, type Bill } from "../common";
import { SAMPLE, type Length } from "../sample";
import { LOGO_H, LOGO_W, logoBytes } from "./logo";

export const COLS = 32;
export type TextOpts = { codePage: number; marksTakeColumn: boolean; feed: number; /** leave out ESC @ at the start (the text follows a raster block that already reset the printer) */ noReset?: boolean; /** the shop logo above the bill name (needs ~3.9 KB more) */ logo?: boolean };

/** Thai marks that sit above or below a letter: they add no width on the paper. */
const MARK = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/;
const width = (s: string, marks: boolean) => { let n = 0; for (const c of s) if (marks || !MARK.test(c)) n++; return n; };

const SWAP: Record<string, string> = { "·": "-", "•": "-", "–": "-", "—": "-", "“": '"', "”": '"', "„": '"', "‘": "'", "’": "'", "…": "...", "×": "x", "\u00a0": " ", "\u2009": " ", "\u200a": " " };
/** Text the printer's Thai code page can show: quotes and dashes made plain, Latin accents dropped, emoji and invisible marks removed. */
export function plain(s: string): string {
  let o = "";
  for (const ch of s.normalize("NFD")) {
    const c = ch.codePointAt(0)!;
    if (c >= 0x0300 && c <= 0x036f) continue; // Latin accent
    if (c === 0x200d || (c >= 0xfe00 && c <= 0xfe0f) || c === 0x200b || c === 0x200c || c === 0xfeff || (c >= 0x1f3fb && c <= 0x1f3ff)) continue; // joiners, variation selectors, skin tones
    if (/\p{Extended_Pictographic}/u.test(ch)) continue; // emoji
    o += SWAP[ch] ?? ch;
  }
  return o;
}

/** Unicode -> CP874/TIS-620 bytes (Thai block maps straight to 0xA1..0xFB). */
export function cp874(s: string): number[] {
  const out: number[] = [];
  for (const ch of plain(s)) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c >= 0x0e01 && c <= 0x0e3a) out.push(c - 0x0e01 + 0xa1);
    else if (c >= 0x0e3f && c <= 0x0e5b) out.push(c - 0x0e3f + 0xdf);
    else if (c === 0xd7) out.push(0x78); // × -> x
    else out.push(0x3f);
  }
  return out;
}

/** Cuts a line into pieces of at most `cols` columns, at Thai word breaks where it can. */
function fit(text: string, cols: number, marks: boolean): string[] {
  const seg = new Intl.Segmenter("th", { granularity: "word" }), lines: string[] = [];
  let cur = "";
  for (const { segment } of seg.segment(text)) {
    if (width(cur + segment, marks) <= cols) { cur += segment; continue; }
    if (cur) { lines.push(cur.trimEnd()); cur = ""; }
    let w = segment.trimStart();
    while (width(w, marks) > cols) { let k = 0, n = 0; for (const c of w) { if (n + (MARK.test(c) && !marks ? 0 : 1) > cols) break; n += MARK.test(c) && !marks ? 0 : 1; k += c.length; } lines.push(w.slice(0, k)); w = w.slice(k); }
    cur = w;
  }
  if (cur.trim()) lines.push(cur.trimEnd());
  return lines;
}

/** GS ! n: the HIGH four bits are width-1, the LOW four bits height-1 (0x10 = twice as wide, 0x01 = twice as tall, 0x33 = 4x4). */
const SZ = (w: number, h: number) => ((w - 1) << 4) | (h - 1);

class Doc {
  b: number[] = [];
  constructor(public o: TextOpts) { if (!o.noReset) this.b.push(0x1b, 0x40); if (o.codePage >= 0) this.b.push(0x1b, 0x74, o.codePage); this.b.push(0x1b, 0x32); } // ESC t n, default line spacing
  raw(...x: number[]) { this.b.push(...x); }
  /** One printed line; size and bold are put back to 1x1 plain at its end. `w` is the width multiplier the columns are counted with. */
  out(s: string, o: { a?: 0 | 1 | 2; w?: number; h?: number; bold?: boolean } = {}) {
    this.raw(0x1b, 0x61, o.a ?? 0);
    if (o.w || o.h) this.raw(0x1d, 0x21, SZ(o.w ?? 1, o.h ?? 1));
    if (o.bold) this.raw(0x1b, 0x45, 1);
    this.b.push(...cp874(s), 0x0a);
    if (o.w || o.h) this.raw(0x1d, 0x21, 0);
    if (o.bold) this.raw(0x1b, 0x45, 0);
  }
  /** left and right text on one line of 32 columns (the gap does not count marks unless told to) */
  row(l: string, r: string, st: { bold?: boolean; h?: number } = {}) {
    const m = this.o.marksTakeColumn, gap = Math.max(1, COLS - width(l, m) - width(r, m));
    this.out(l + " ".repeat(gap) + r, st);
  }
  rule(c: string) { this.out(c.repeat(COLS)); }
  end() { this.raw(0x1b, 0x61, 0, 0x1b, 0x64, this.o.feed); return new Uint8Array(this.b); }
}

/** The logo as GS v 0 raster blocks of `band` rows each (one block when band >= 176), centred with ESC a 1 and back to left at the end. Null when the logo cannot be read. */
export function logoBands(band = LOGO_H): Uint8Array[] | null {
  const px = logoBytes();
  if (!px) return null;
  const rowB = LOGO_W / 8, out: Uint8Array[] = [];
  for (let y = 0; y < LOGO_H; y += band) {
    const n = Math.min(band, LOGO_H - y), first = y === 0, last = y + n >= LOGO_H;
    const head = [...(first ? [0x1b, 0x40, 0x1b, 0x61, 1] : []), 0x1d, 0x76, 0x30, 0, rowB & 255, 0, n & 255, n >> 8], data = px.subarray(y * rowB, (y + n) * rowB), tail = last ? [0x1b, 0x61, 0] : [];
    const u = new Uint8Array(head.length + data.length + tail.length);
    u.set(head); u.set(data, head.length); u.set(tail, head.length + data.length);
    out.push(u);
  }
  return out;
}

/**
 * The logo padded with white to the full paper width (48 bytes a row), as image mode does: no ESC a, only ESC @ before the first band.
 * Same commands, in the same order, as escposJob().
 */
export function logoBandsFull(band = LOGO_H): Uint8Array[] | null {
  const px = logoBytes();
  if (!px) return null;
  const rowB = LOGO_W / 8, full = 48, left = (full - rowB) >> 1, out: Uint8Array[] = [];
  for (let y = 0; y < LOGO_H; y += band) {
    const n = Math.min(band, LOGO_H - y), head = [...(y === 0 ? [0x1b, 0x40] : []), 0x1d, 0x76, 0x30, 0, full, 0, n & 255, n >> 8];
    const u = new Uint8Array(head.length + full * n);
    u.set(head);
    for (let r = 0; r < n; r++) u.set(px.subarray((y + r) * rowB, (y + r + 1) * rowB), head.length + r * full + left);
    out.push(u);
  }
  return out;
}

/** The whole logo in one block (what the booth bill sends). */
export function logoPart(): Uint8Array | null {
  const b = logoBands();
  return b ? b[0] : null;
}

/** A very short test (logo + one line, a little paper): the logo bands and the text apart, so each can be sent with its own pacing. */
export function logoTestParts(o: TextOpts, band: number, full: boolean, textToo: boolean): { bands: Uint8Array[]; text: Uint8Array | null } {
  const d = new Doc({ ...o, noReset: full });
  d.out("ทดสอบโลโก้", { a: 1, bold: true });
  return { bands: (full ? logoBandsFull(band) : logoBands(band)) ?? [], text: textToo ? d.end() : null };
}

/** Logo block (if wanted and readable) and the text of a booth bill, apart: a logo that fails to send must not stop the text. */
export function boothTextParts(b: Bill, name: string, foot: string, o: TextOpts): { logo: Uint8Array | null; text: Uint8Array } {
  return { logo: o.logo ? logoPart() : null, text: boothTextBill(b, name, foot, o) };
}

/** A booth bill (real or sample) as 58 mm text: queue number first, items bold, total big and flush right. */
export function boothTextBill(b: Bill, name: string, foot: string, o: TextOpts): Uint8Array {
  const T = calc(b), f = moneyFmt([T.s, T.d, T.v, T.t]), d = new Doc(o), m = o.marksTakeColumn;
  for (const l of fit(name, COLS, m)) d.out(l, { a: 1, h: 2, bold: true });
  d.out("คิวของคุณ", { a: 1 });
  const qm = b.k.length * 4 <= COLS ? 4 : b.k.length * 3 <= COLS ? 3 : b.k.length * 2 <= COLS ? 2 : 1;
  d.out(b.k, { a: 1, w: qm, h: qm, bold: true });
  d.row(b.at, b.off ? "รอเลขที่บิล" : `บิล #${b.no}`);
  if (b.off) d.out("** ขายตอนไม่มีเน็ต **", { a: 1, bold: true });
  d.rule("-");
  const QW = 4;
  for (const i of b.it) {
    const price = f(Math.round(i.q * i.p * 100)), head = `${i.q}x`.padEnd(QW), room = COLS - QW - price.length - 1;
    const lines = fit(i.n, room, m);
    d.row(head + (lines[0] ?? ""), price, { bold: true });
    for (const l of lines.slice(1)) d.out(" ".repeat(QW) + l, { bold: true });
    if (i.q > 1) d.out(" ".repeat(QW) + `หน่วยละ ${f(i.p * 100)}`);
    if (i.o) for (const l of fit(i.o, COLS - QW, m)) d.out(" ".repeat(QW) + l);
  }
  d.rule("-");
  if (T.d || T.v) { d.row("รวม", f(T.s)); if (T.d) d.row("ส่วนลด", "-" + f(T.d)); if (T.v) d.row(`ค่าบริการ ${(b.svc ?? b.svcBp ?? 0) / 100}%`, f(T.v)); }
  // total: the word 1x2 on the left, the digits 2x2 on the right; the gap is counted with the digits twice as wide
  const word = "ยอดสุทธิ", ww = width(word, m), tot = f(T.t), big = ww + 1 + tot.length * 2 <= COLS;
  d.raw(0x1b, 0x61, 0, 0x1b, 0x45, 1, 0x1d, 0x21, SZ(1, 2));
  d.b.push(...cp874(word + " ".repeat(big ? COLS - ww - tot.length * 2 : Math.max(1, COLS - ww - tot.length))));
  if (big) d.raw(0x1d, 0x21, SZ(2, 2));
  d.b.push(...cp874(tot), 0x0a);
  d.raw(0x1d, 0x21, 0, 0x1b, 0x45, 0);
  d.rule("=");
  const cash = b.pay.find((x) => x[0] === "เงินสด");
  if (b.pay.length > 1) for (const x of b.pay) d.row(x[0] === "โอน" ? "โอนเงิน" : x[0], f(Math.round((x[1] ?? 0) * 100)));
  else if (!cash) d.row("โอนเงิน", f(T.t));
  if (cash && b.got) {
    d.row(b.pay.length > 1 ? "รับเงินสดมา" : "รับเงินสด", f(Math.round(b.got * 100)));
    const c = b.got - (cash[1] ?? 0);
    if (c) d.row("เงินทอน", f(Math.round(c * 100)), { bold: true, h: 2 });
  }
  for (const l of fit(foot, COLS, m)) d.out(l, { a: 1 });
  return d.end();
}

/** The sample booth bill, as text. */
export function boothTextJob(len: Length, o: TextOpts): Uint8Array {
  const { name, foot, bills } = SAMPLE.booth, p = boothTextParts(bills[len], name, foot, o);
  if (!p.logo) return p.text;
  const all = new Uint8Array(p.logo.length + p.text.length);
  all.set(p.logo); all.set(p.text, p.logo.length);
  return all;
}

/** A short sheet to check the code page: stacked vowels and tone marks, column ruler, sizes, aligned prices. */
export function thaiTestJob(o: TextOpts): Uint8Array {
  const d = new Doc(o);
  d.out("ทดสอบภาษาไทย", { a: 1, bold: true });
  d.out("12345678901234567890123456789012");
  d.out("น้ำ ที่ ผู้ ปิ้ง ป่า เสื้อ ก็ ซื้อ");
  d.out("น้ำ ที่ ผู้ ปิ้ง", { w: 2, h: 2 });
  d.out("กว้าง 2 เท่า", { w: 2 });
  d.out("สูง 2 เท่า", { h: 2 });
  d.out("4x4 A27", { w: 4, h: 4, bold: true });
  d.row("1x ข้าวหมูทอด", "60", { bold: true });
  d.row("2x น้ำเปล่า", "20", { bold: true });
  d.row("1x ผู้ปิ้งไก่ที่รัก", "185", { bold: true });
  d.row("รวม", "265");
  d.out("12345678901234567890123456789012");
  return d.end();
}
