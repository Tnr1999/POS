// Shared pieces for drawing a receipt as a black-and-white picture (sample bills only: nothing here reads or writes the database).
export type Item = { q: number; n: string; p: number; o?: string };
/** `exact` (satang) carries the totals a real bill was saved with, so the picture can never disagree with the record. */
export type Bill = { exact?: { s: number; d: number; v: number; t: number }; svcBp?: number; no?: string; by: string; at: string; k: string; disc?: number; svc?: number; off?: boolean; it: Item[]; pay: [string, number | null][]; got?: number };
export type Paper = 58 | 80;

export const FONT = 'Anuphan, "Noto Sans Thai", Thonburi, sans-serif';
export const dotsOf = (p: Paper) => (p === 58 ? 384 : 576); // 203 dpi: 8 dots per mm, 48 mm / 72 mm of printable width
export const baseOf = (p: Paper) => (p === 58 ? 25 : 28);

/** Money in satang for one bill (the sample bills are in baht, so everything is x100 here). */
export function calc(b: Bill) {
  if (b.exact) return b.exact;
  let s = 0;
  for (const i of b.it) s += Math.round(i.q * i.p * 100);
  const d = Math.round((b.disc ?? 0) * 100);
  const v = Math.round(((s - d) * (b.svc ?? 0)) / 1e4);
  return { s, d, v, t: s - d + v };
}
export const moneyFmt = (all: number[]) => {
  const dec = all.some((x) => Math.round(x) % 100);
  return (x: number) => (Math.round(x) / 100).toLocaleString("en-US", { minimumFractionDigits: dec ? 2 : 0, maximumFractionDigits: dec ? 2 : 0 });
};

/** Thai has no spaces: break at word boundaries (Intl.Segmenter), and inside a word only when it is wider than the line. */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("th", { granularity: "word" }) : null;
  const words = seg ? [...seg.segment(text)].map((s) => s.segment) : text.split(/(?<= )/);
  const lines: string[] = [];
  let cur = "";
  const push = (w: string) => {
    if (ctx.measureText(cur + w).width <= maxW || cur === "") { cur += w; return; }
    lines.push(cur.trimEnd());
    cur = w.trimStart();
  };
  for (const w of words) {
    if (ctx.measureText(w).width > maxW) { for (const ch of w) push(ch); } else push(w);
  }
  if (cur) lines.push(cur.trimEnd());
  return lines.length ? lines : [""];
}

/** A pen that walks down a tall canvas; `finish` crops it and turns every pixel pure black or pure white. */
export class Pen {
  readonly c: HTMLCanvasElement;
  readonly x: CanvasRenderingContext2D;
  y = 0;
  constructor(readonly w: number) {
    this.c = document.createElement("canvas");
    this.c.width = w;
    this.c.height = 6000;
    this.x = this.c.getContext("2d", { willReadFrequently: true })!;
    this.x.fillStyle = "#fff";
    this.x.fillRect(0, 0, w, 6000);
    this.x.fillStyle = "#000";
    this.x.textBaseline = "alphabetic";
  }
  font(px: number, weight = 600) { this.x.font = `${weight} ${px}px ${FONT}`; }
  width(s: string) { return this.x.measureText(s).width; }
  /** One text line: `at` is the left edge (or the right edge when align is "right", the middle when "center"). */
  text(s: string, at: number, px: number, weight: number, align: CanvasTextAlign = "left", color = "#000") {
    this.font(px, weight);
    this.x.fillStyle = color;
    this.x.textAlign = align;
    this.x.fillText(s, at, this.y + px * 1.05);
    this.x.fillStyle = "#000";
  }
  gap(n: number) { this.y += n; }
  dash(thick = 3, on = 10, off = 8, gapAround = 14) {
    this.y += gapAround;
    for (let x = 0; x < this.w; x += on + off) this.x.fillRect(x, this.y, Math.min(on, this.w - x), thick);
    this.y += thick + gapAround;
  }
  rule(thick = 3, gapAround = 12) { this.y += gapAround; this.x.fillRect(0, this.y, this.w, thick); this.y += thick + gapAround; }
  box(x: number, y: number, w: number, h: number, r: number, fill: boolean, border = 5) {
    const c = this.x;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    if (fill) { c.fillStyle = "#000"; c.fill(); } else { c.lineWidth = border; c.strokeStyle = "#000"; c.roundRect(x + border / 2, y + border / 2, w - border, h - border, r); c.stroke(); }
    c.fillStyle = "#000";
  }
  /** Crops the tall canvas and returns a 1-bit black/white PNG (a few KB: the whole bill travels inside a link). */
  async finish(pad = 20): Promise<string> {
    const h = Math.ceil(this.y + pad);
    const img = this.x.getImageData(0, 0, this.w, h);
    const d = img.data;
    const rowBytes = Math.ceil(this.w / 8);
    const raw = new Uint8Array((rowBytes + 1) * h); // each row starts with filter type 0
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < this.w; x++) {
        const i = (y * this.w + x) * 4;
        const lum = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
        if (lum >= 150) raw[y * (rowBytes + 1) + 1 + (x >> 3)] |= 0x80 >> (x & 7); // 1 = white; thermal paper prints black or nothing, no grey
      }
    }
    return pngDataUrl1bit(raw, this.w, h);
  }
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("deflate")); // zlib format, what PNG wants
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function pngDataUrl1bit(raw: Uint8Array, w: number, h: number): Promise<string> {
  const zdata = await deflate(raw);
  const chunk = (type: string, body: Uint8Array) => {
    const out = new Uint8Array(12 + body.length), v = new DataView(out.buffer);
    v.setUint32(0, body.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(body, 8);
    v.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)));
    return out;
  };
  const ihdr = new Uint8Array(13), iv = new DataView(ihdr.buffer);
  iv.setUint32(0, w); iv.setUint32(4, h);
  ihdr[8] = 1; ihdr[9] = 0; // 1 bit per pixel, greyscale
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zdata), chunk("IEND", new Uint8Array(0))];
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  let bin = "";
  for (let i = 0; i < all.length; i += 0x8000) bin += String.fromCharCode(...all.subarray(i, i + 0x8000));
  return "data:image/png;base64," + btoa(bin);
}

export async function loadFonts() {
  if (typeof document === "undefined" || !document.fonts) return;
  await Promise.all([400, 500, 600, 700].map((w) => document.fonts.load(`${w} 24px Anuphan`, "กขค 0123 ฿"))).catch(() => {});
  await document.fonts.ready;
}

/** The lines of every item: quantity, name (wrapped), amount, and the small notes under it. Returns nothing: it draws. */
export function drawItems(p: Pen, b: Bill, f: (n: number) => string, base: number, opts: { qSuffix: string; qBold: number; nameWeight: number }) {
  const qs = b.it.map((i) => `${i.q}${opts.qSuffix}`);
  p.font(base, 700);
  const qW = Math.max(...qs.map((s) => p.width(s))) + 8;
  p.font(base, 600);
  const aW = Math.max(...b.it.map((i) => p.width(f(Math.round(i.q * i.p * 100))))) + 6;
  const nW = p.w - qW - aW - 16;
  b.it.forEach((i, idx) => {
    p.gap(idx === 0 ? 0 : 10);
    p.font(base, opts.nameWeight);
    const lines = wrapText(p.x, i.n, nW);
    p.text(qs[idx], 0, base, opts.qBold);
    p.text(f(Math.round(i.q * i.p * 100)), p.w, base, 600, "right");
    lines.forEach((l, li) => { p.text(l, qW + 8, base, opts.nameWeight); if (li < lines.length - 1) p.gap(base * 1.36); });
    p.gap(base * 1.36);
    const small = base * 0.9;
    for (const note of [i.o, i.q > 1 ? `หน่วยละ ${f(i.p * 100)}` : undefined]) {
      if (!note) continue;
      p.font(small, 500);
      for (const l of wrapText(p.x, note, nW)) { p.text(l, qW + 8, small, 500); p.gap(small * 1.4); }
    }
  });
}
