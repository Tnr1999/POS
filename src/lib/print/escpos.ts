// ESC/POS raster printing for cheap 58 mm thermal printers (384 dots = 48 bytes a row). Pure functions: no Bluetooth in here.

export type Bitmap = { w: number; h: number; bytes: number; data: Uint8Array }; // data: 1 = black, rows of `bytes`

/** Reads a PNG data URL and makes a black/white bitmap (same threshold as the bill picture). */
export async function bitmapFromPng(dataUrl: string): Promise<Bitmap> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const w = img.naturalWidth, h = img.naturalHeight, c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0);
  const px = x.getImageData(0, 0, w, h).data, bytes = Math.ceil(w / 8), data = new Uint8Array(bytes * h);
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) {
    const o = (y * w + i) * 4;
    if (px[o] * 0.3 + px[o + 1] * 0.59 + px[o + 2] * 0.11 < 150) data[y * bytes + (i >> 3)] |= 0x80 >> (i & 7);
  }
  return { w, h, bytes, data };
}

export type EscOpts = { band: number; feed: number };

/** ESC @ (reset), then the picture in bands of `band` rows, each its own GS v 0 command, then `feed` blank lines to reach the tear bar. */
export function escposJob(b: Bitmap, o: EscOpts): Uint8Array {
  const parts: number[][] = [[0x1b, 0x40]];
  const out: Uint8Array[] = [];
  let len = 2;
  for (let y = 0; y < b.h; y += o.band) {
    const n = Math.min(o.band, b.h - y), head = new Uint8Array([0x1d, 0x76, 0x30, 0, b.bytes & 255, b.bytes >> 8, n & 255, n >> 8]);
    out.push(head, b.data.subarray(y * b.bytes, (y + n) * b.bytes));
    len += head.length + n * b.bytes;
  }
  const tail = [0x1b, 0x64, Math.max(0, Math.min(255, o.feed))]; // ESC d n: feed n lines
  len += tail.length;
  const all = new Uint8Array(len);
  let p = 0;
  all.set(parts[0], p); p += 2;
  for (const u of out) { all.set(u, p); p += u.length; }
  all.set(tail, p);
  return all;
}

export function chunks(data: Uint8Array, size: number): Uint8Array[] {
  const r: Uint8Array[] = [];
  for (let i = 0; i < data.length; i += size) r.push(data.subarray(i, i + size));
  return r;
}
