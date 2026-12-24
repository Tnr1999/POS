/** Pure helpers for kitchen/bar notifications (web push). No database, no secrets: testable. */
import { clean } from "./discord";

export type PushStation = "KITCHEN" | "BAR";
/** Who a phone listens for: the kitchen, the bar, or the floor staff ("a dish is ready to carry"). */
export type PushTopic = PushStation | "SERVE";
export const PUSH_SAY: Record<PushStation, string> = { KITCHEN: "ครัวเข้าแล้ว", BAR: "เครื่องดื่มเข้าแล้ว" };

/** For the floor staff: only that food is ready, with the table small underneath. Tapping opens that table's bill. */
export function servedPayload(where: string, orderId: string) {
  return { title: "อาหารเสร็จแล้ว", body: clean(where, 30), tag: `served-${Date.now()}`, url: `/shop?order=${encodeURIComponent(orderId)}`, station: "SERVE" as const };
}

/** What the phone shows: "ครัวเข้าแล้ว · โต๊ะ 3" and the dishes. Text is bounded, because a push payload is small. */
export function pushPayload(station: PushStation, where: string, lines: { name: string; qty: number; note?: string | null }[]) {
  const shown = lines.slice(0, 6).map((l) => `${l.qty} × ${clean(l.name, 40)}${l.note ? ` (${clean(l.note, 30)})` : ""}`);
  const more = lines.length - shown.length;
  return {
    title: `${PUSH_SAY[station]} · ${clean(where, 30)}`,
    body: shown.join("\n") + (more > 0 ? `\n+${more} รายการ` : ""),
    tag: `order-${Date.now()}`, // every order is its own banner and its own sound
    url: "/shop/kitchen",
    station,
  };
}

/** A browser subscription as it arrives from the page. Anything else is refused. */
export function parseSubscription(v: unknown): { endpoint: string; p256dh: string; auth: string } | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const { endpoint } = o;
  const p256dh = o.keys?.p256dh, auth = o.keys?.auth;
  if (typeof endpoint !== "string" || typeof p256dh !== "string" || typeof auth !== "string") return null;
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || p256dh.length > 200 || auth.length > 100) return null;
  return { endpoint, p256dh, auth };
}

/** The key the browser needs, from base64url text. */
export function urlBase64ToBytes(b64: string): Uint8Array {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Where this device stands, for the button on the kitchen screen. iPhone only supports push from the Home Screen app. */
export type PushSupport = "ok" | "need-home-screen" | "unsupported";
export function pushSupport(env: { ua: string; standalone: boolean; hasPush: boolean }): PushSupport {
  const ios = /iPhone|iPad|iPod/.test(env.ua);
  if (ios && !env.standalone) return "need-home-screen";
  return env.hasPush ? "ok" : "unsupported";
}
