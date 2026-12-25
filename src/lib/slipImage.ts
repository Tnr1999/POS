/** Make a phone photo small enough to send and still easy to read: long side at most 1600 px, JPEG. */
export const SLIP_SIDE = 1600;
export const SLIP_TARGET_BYTES = 2_500_000;

export function fitSize(w: number, h: number, max = SLIP_SIDE): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** Browser only. Falls back to the original when it cannot be decoded here and is already small enough. */
export async function shrinkImage(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const { w, h } = fitSize(bmp.width, bmp.height);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    for (const q of [0.85, 0.75, 0.6, 0.45]) {
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", q));
      if (blob && blob.size <= SLIP_TARGET_BYTES) return blob;
    }
    throw new Error("too big");
  } catch {
    if (file.size <= 3_500_000 && /^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    throw new Error("cannot prepare photo");
  }
}
