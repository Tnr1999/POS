import "server-only";
import { sendNotification } from "web-push";
import { prisma } from "./db";
import { pushPayload, type PushStation } from "@/lib/push";

/**
 * New-order notifications to the phones that asked for them on the kitchen / bar screen. Environment (names only, values live in Vercel):
 *   VAPID_PUBLIC_KEY  VAPID_PRIVATE_KEY  VAPID_SUBJECT (mailto: or https: address of the shop)
 * Without them nothing is sent and nothing breaks. Called only after the response (see notify.ts), so an order is never slower.
 */
export function pushReady(): boolean {
  return !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
}

export async function sendStationPush(station: PushStation, where: string, lines: { name: string; qty: number; note?: string | null }[]) {
  if (!pushReady()) return;
  const subs = await prisma.pushSubscription.findMany({ where: { station } });
  if (subs.length === 0) return;
  const payload = JSON.stringify(pushPayload(station, where, lines));
  const opts = { vapidDetails: { subject: process.env.VAPID_SUBJECT!, publicKey: process.env.VAPID_PUBLIC_KEY!, privateKey: process.env.VAPID_PRIVATE_KEY! }, TTL: 600, urgency: "high" as const, timeout: 4000 };
  const dead: string[] = [];
  await Promise.all(subs.map(async (s) => {
    try { await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, opts); }
    catch (e) { const code = (e as { statusCode?: number }).statusCode; if (code === 404 || code === 410) dead.push(s.endpoint); }
  }));
  if (dead.length > 0) await prisma.pushSubscription.deleteMany({ where: { endpoint: { in: dead } } });
}
