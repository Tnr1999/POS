/** Pure rules for menu photos: what we accept, what we name it. No I/O, so it is easy to test. */

export const MAX_UPLOAD_BYTES = 1024 * 1024; // after the browser has resized it
export const MAX_ORIGINAL_BYTES = 10 * 1024 * 1024; // what a person may pick from the phone

export type ImageType = "webp" | "jpeg" | "png";
export const MIME: Record<ImageType, string> = { webp: "image/webp", jpeg: "image/jpeg", png: "image/png" };
const EXT: Record<ImageType, string> = { webp: "webp", jpeg: "jpg", png: "png" };

/** Looks at the first bytes, not at the name or the type the browser claims. */
export function sniffImage(b: Uint8Array): ImageType | null {
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "png";
  return null;
}

export type Checked = { ok: true; type: ImageType } | { ok: false; error: string };

export function checkUpload(b: Uint8Array): Checked {
  if (b.length === 0) return { ok: false, error: "ไม่พบไฟล์รูป" };
  if (b.length > MAX_UPLOAD_BYTES) return { ok: false, error: "รูปใหญ่เกิน 1 MB เลือกรูปอื่นหรือถ่ายใหม่" };
  const type = sniffImage(b);
  if (!type) return { ok: false, error: "ใช้ได้เฉพาะรูป WebP, JPG หรือ PNG" };
  return { ok: true, type };
}

const SAFE = /[^A-Za-z0-9_-]/g;

/** `<shopId>/<menuId>-<random>.<ext>`. A new item has no id yet, so it is filed under "new". */
export function imagePath(shopId: string | number, menuId: string | null | undefined, type: ImageType, random: string): string {
  const owner = String(menuId ?? "").replace(SAFE, "").slice(0, 40) || "new";
  const rnd = random.replace(SAFE, "").slice(0, 16) || "x";
  return `${String(shopId).replace(SAFE, "") || "0"}/${owner}-${rnd}.${EXT[type]}`;
}

/** Only paths we would have written ourselves are ever deleted. */
export function isOwnPath(p: string): boolean {
  return /^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.(webp|jpg|png)$/.test(p);
}
