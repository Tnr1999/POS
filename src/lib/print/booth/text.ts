// Booth receipt as plain ESC/POS text (58 mm, font A = 32 columns), code page PC874 (Thai). Booth code only.
import { calc, moneyFmt, type Bill } from "../common";
import { SAMPLE, type Length } from "../sample";

export const COLS = 32;
export type TextOpts = { codePage: number; marksTakeColumn: boolean; feed: number };

/** Thai marks that sit above or below a letter: they add no width on the paper. */
const MARK = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/;
const width = (s: string, marks: boolean) => { let n = 0; for (const c of s) if (marks || !MARK.test(c)) n++; return n; };

/** Unicode -> CP874/TIS-620 bytes (Thai block maps straight to 0xA1..0xFB). */
export function cp874(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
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

class Doc {
  b: number[] = [0x1b, 0x40];
  constructor(public o: TextOpts) { if (o.codePage >= 0) this.b.push(0x1b, 0x74, o.codePage); this.b.push(0x1b, 0x32); } // ESC t n, default line spacing
  raw(...x: number[]) { this.b.push(...x); }
  align(a: 0 | 1 | 2) { this.raw(0x1b, 0x61, a); }
  size(n: number) { this.raw(0x1d, 0x21, n); } // GS ! n: 0x00 normal, 0x11 double width+height
  bold(on: boolean) { this.raw(0x1b, 0x45, on ? 1 : 0); }
  line(s: string) { this.b.push(...cp874(s), 0x0a); }
  /** left text and right text on one line of `cols` columns; the gap ignores marks unless told otherwise */
  row(l: string, r: string, cols = COLS) {
    const gap = Math.max(1, cols - width(l, this.o.marksTakeColumn) - width(r, this.o.marksTakeColumn));
    this.line(l + " ".repeat(gap) + r);
  }
  dash() { this.line("-".repeat(COLS)); }
  end() { this.raw(0x1b, 0x64, this.o.feed); return new Uint8Array(this.b); }
}

/** The sample booth bill, as text. */
export function boothTextJob(len: Length, o: TextOpts): Uint8Array {
  const { name, foot, bills } = SAMPLE.booth, b: Bill = bills[len], T = calc(b), f = moneyFmt([T.s, T.d, T.v, T.t]);
  const d = new Doc(o), m = o.marksTakeColumn;
  d.align(1); d.bold(true); for (const l of fit(name, COLS, m)) d.line(l); d.bold(false);
  d.line("คิวของคุณ");
  d.size(0x11); d.bold(true); d.line(b.k); d.bold(false); d.size(0);
  d.align(0);
  d.row(b.at, b.off ? "" : `บิล #${b.no}`);
  d.dash();
  for (const i of b.it) {
    const price = f(Math.round(i.q * i.p * 100)), head = `${i.q}x `, room = COLS - head.length - price.length - 1;
    const lines = fit(i.n, room, m), pad = (s: string) => s;
    d.row(head + pad(lines[0] ?? ""), price);
    for (const l of lines.slice(1)) d.line(" ".repeat(head.length) + l);
    for (const x of [i.o, i.q > 1 ? `หน่วยละ ${f(i.p * 100)}` : undefined]) if (x) for (const l of fit(x, COLS - head.length, m)) d.line(" ".repeat(head.length) + l);
  }
  d.dash();
  if (T.d || T.v) { d.row("รวม", f(T.s)); if (T.d) d.row("ส่วนลด", "-" + f(T.d)); if (T.v) d.row(`ค่าบริการ ${(b.svc ?? 0) / 100}%`, f(T.v)); }
  d.bold(true); d.size(0x01); d.row("ยอดสุทธิ", f(T.t), COLS / 2); d.size(0); d.bold(false); // double width: each char takes 2 columns
  const cash = b.pay.find((x) => x[0] === "เงินสด");
  if (b.pay.length > 1) for (const x of b.pay) d.row(x[0] === "โอน" ? "โอนเงิน" : x[0], f(Math.round((x[1] ?? 0) * 100)));
  else if (!cash) d.row("โอนเงิน", f(T.t));
  if (cash && b.got) { d.row("รับเงินสด", f(Math.round(b.got * 100))); const c = b.got - (cash[1] ?? 0); if (c) { d.bold(true); d.row("เงินทอน", f(Math.round(c * 100))); d.bold(false); } }
  d.align(1); d.line(""); for (const l of fit(foot, COLS, m)) d.line(l);
  return d.end();
}

/** A short sheet to check the code page: stacked vowels and tone marks, column ruler, aligned prices. */
export function thaiTestJob(o: TextOpts): Uint8Array {
  const d = new Doc(o);
  d.align(1); d.bold(true); d.line("ทดสอบภาษาไทย"); d.bold(false);
  d.align(0);
  d.line("12345678901234567890123456789012");
  d.line("น้ำ ที่ ผู้ ปิ้ง ป่า เสื้อ ก็ ซื้อ");
  d.size(0x11); d.line("น้ำ ที่ ผู้ ปิ้ง"); d.size(0);
  d.row("1x ข้าวหมูทอด", "60");
  d.row("2x น้ำเปล่า", "20");
  d.row("1x ผู้ปิ้งไก่ที่รัก", "185");
  d.row("รวม", "265");
  d.line("12345678901234567890123456789012");
  return d.end();
}
