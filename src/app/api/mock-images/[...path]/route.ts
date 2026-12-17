import { readFile } from "node:fs/promises";
import path from "node:path";
import { MIME, isOwnPath, sniffImage } from "@/lib/menuImage";
import { mockDir } from "@/server/storage";

/** Dev/QA only: serves photos saved while MENU_IMAGE_MOCK=1. Without that variable this route does not exist. */
export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  if (process.env.MENU_IMAGE_MOCK !== "1") return new Response("Not found", { status: 404 });
  const p = (await ctx.params).path.join("/");
  if (!isOwnPath(p)) return new Response("Not found", { status: 404 });
  try {
    const bytes = await readFile(path.join(/*turbopackIgnore: true*/ mockDir(), p));
    const t = sniffImage(bytes);
    return new Response(new Uint8Array(bytes), { headers: { "Content-Type": t ? MIME[t] : "application/octet-stream", "Cache-Control": "no-store" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
