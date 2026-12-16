import "server-only";
import { headers } from "next/headers";

/** Public origin used inside QR codes: the configured domain, else whatever host this request came in on. */
export async function baseUrl(): Promise<string> {
  const env = process.env.NEXT_PUBLIC_BASE_URL?.replace(/\/+$/, "");
  if (env && !env.includes("localhost")) return env;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return env ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
