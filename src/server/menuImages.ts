import { randomBytes } from "node:crypto";
import { checkUpload, imagePath } from "@/lib/menuImage";
import { getShop } from "./shop";
import { putImage, uploadsEnabled } from "./storage";

export type UploadResult = { ok: true; url: string } | { ok: false; error: string };

/** Validates the file the browser sent and stores it. The caller must already have checked the role. */
export async function uploadMenuImage(file: unknown, menuId: string | null): Promise<UploadResult> {
  if (!uploadsEnabled()) return { ok: false, error: "ยังไม่ได้เปิดใช้การอัปโหลดรูป ใช้ลิงก์รูปแทนได้" };
  if (!(file instanceof Blob)) return { ok: false, error: "ไม่พบไฟล์รูป" };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const c = checkUpload(bytes);
  if (!c.ok) return c;
  try {
    const shop = await getShop();
    const p = imagePath(shop.id, menuId, c.type, randomBytes(6).toString("hex"));
    return { ok: true, url: await putImage(p, bytes, c.type) };
  } catch (e) {
    console.error("menu image upload failed", e);
    return { ok: false, error: "อัปโหลดรูปไม่สำเร็จ ลองใหม่อีกครั้ง" };
  }
}
