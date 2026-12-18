import { MAX_ORIGINAL_BYTES } from "./menuImage";

const MAX_EDGE = 640; // cards show a photo at most ~400px wide

/** Browser side: shrink a picked photo to at most 640px on the long edge, WebP ~0.78 (JPEG where WebP is not available). */
export async function resizeForUpload(file: File): Promise<{ ok: true; blob: Blob } | { ok: false; error: string }> {
  if (!file.type.startsWith("image/")) return { ok: false, error: "เลือกไฟล์รูปภาพ" };
  if (file.size > MAX_ORIGINAL_BYTES) return { ok: false, error: "ไฟล์ใหญ่เกิน 10 MB เลือกรูปอื่น" };
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return { ok: false, error: "เปิดรูปนี้ไม่ได้ ลองรูปอื่น (WebP, JPG, PNG)" };
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { ok: false, error: "ย่อรูปไม่ได้ในเครื่องนี้" };
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const toBlob = (type: string, q: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));
  let blob = await toBlob("image/webp", 0.78);
  if (!blob || blob.type !== "image/webp") blob = await toBlob("image/jpeg", 0.78); // Safari may not encode WebP
  if (!blob) return { ok: false, error: "ย่อรูปไม่สำเร็จ" };
  return { ok: true, blob };
}
