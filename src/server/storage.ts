import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { MIME, isOwnPath, type ImageType } from "@/lib/menuImage";
import { getShop } from "./shop";

/**
 * Where menu photos live. Production: a PUBLIC Supabase Storage bucket, reached with the service-role key
 * (server only). Dev/QA: set MENU_IMAGE_MOCK=1 to write into a local folder instead, so tests never touch Supabase.
 * With neither configured, uploads are simply off and the link field keeps working.
 */
const BUCKET = "menu-images";
const MOCK_PREFIX = "/api/mock-images/";

const supa = () => {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return url && key ? { url, key } : null;
};
/** Local mock storage. Ignored in a production build unless the test machine also sets MENU_IMAGE_MOCK_ALLOW_PROD=1, so a stray variable on the live site cannot switch it on. */
export const mockOn = () => process.env.MENU_IMAGE_MOCK === "1" && (process.env.NODE_ENV !== "production" || process.env.MENU_IMAGE_MOCK_ALLOW_PROD === "1");
export const mockDir = () => process.env.MENU_IMAGE_MOCK_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), ".mock-storage");

export const uploadsEnabled = () => mockOn() || supa() !== null;

/** Stores the bytes and returns the public URL. Throws on failure. */
export async function putImage(p: string, bytes: Uint8Array, type: ImageType): Promise<string> {
  if (!isOwnPath(p)) throw new Error("bad path");
  if (mockOn()) {
    const f = path.join(/*turbopackIgnore: true*/ mockDir(), p);
    await mkdir(path.dirname(f), { recursive: true });
    await writeFile(f, bytes);
    return MOCK_PREFIX + p;
  }
  const s = supa();
  if (!s) throw new Error("storage not configured");
  const res = await fetch(`${s.url}/storage/v1/object/${BUCKET}/${p}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${s.key}`, apikey: s.key, "Content-Type": MIME[type], "Cache-Control": "max-age=31536000" },
    body: bytes as unknown as BodyInit,
  });
  if (!res.ok) throw new Error(`storage upload failed: ${res.status}`);
  return `${s.url}/storage/v1/object/public/${BUCKET}/${p}`;
}

/** The storage path behind one of our public URLs, or null for any other link (those are never touched). */
export function ownPathOf(url: string | null | undefined): string | null {
  if (!url) return null;
  let rest: string | null = null;
  if (url.startsWith(MOCK_PREFIX)) rest = url.slice(MOCK_PREFIX.length);
  else {
    const s = supa();
    const pre = s ? `${s.url}/storage/v1/object/public/${BUCKET}/` : null;
    if (pre && url.startsWith(pre)) rest = url.slice(pre.length);
  }
  return rest && isOwnPath(rest) ? rest : null;
}

/** Best effort: a leftover file costs nothing, a failed save would cost a sale. Never throws. */
export async function deleteImageByUrl(url: string | null | undefined): Promise<void> {
  const p = ownPathOf(url);
  if (!p) return;
  try {
    // Only this shop's own folder: never another shop's files.
    if (!p.startsWith(`${(await getShop()).id}/`)) return;
    if (url!.startsWith(MOCK_PREFIX) && mockOn()) {
      await rm(path.join(/*turbopackIgnore: true*/ mockDir(), p), { force: true });
      return;
    }
    const s = supa();
    if (!s) return;
    await fetch(`${s.url}/storage/v1/object/${BUCKET}/${p}`, { method: "DELETE", headers: { Authorization: `Bearer ${s.key}`, apikey: s.key } });
  } catch (e) {
    console.error("menu image delete failed", e);
  }
}
