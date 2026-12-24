import "server-only";
import { createECDH, hkdfSync } from "node:crypto";
import { sendNotification } from "web-push";
import { authSecret } from "@/lib/auth";
import { prisma } from "./db";
import { pushPayload, servedPayload, type PushStation, type PushTopic } from "@/lib/push";

/**
 * The keys that identify this server to the phones' push services (VAPID). Set VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY (+ VAPID_SUBJECT) to choose
 * your own; otherwise they are derived from AUTH_SECRET (HKDF with its own label), so there is nothing extra to configure and the same
 * secret always gives the same keys. The derived private key is never logged or sent anywhere; the public one is meant to be public.
 * Changing AUTH_SECRET changes the keys: phones then have to press "แจ้งเตือน" once more.
 */
export type Vapid = { publicKey: string; privateKey: string; subject: string };
const b64u = (b: Buffer) => b.toString("base64url");
export function vapidFor(secret: string, env: Record<string, string | undefined> = process.env): Vapid {
  const subject = env.VAPID_SUBJECT || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : env.VERCEL_URL ? `https://${env.VERCEL_URL}` : "mailto:shop@pos.invalid");
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) return { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject };
  const ecdh = createECDH("prime256v1");
  for (let i = 0; ; i++) { // a 32-byte value is a valid P-256 key except with negligible probability; the counter covers that
    const d = Buffer.from(hkdfSync("sha256", secret, "pos-vapid-v1", `vapid-p256:${i}`, 32));
    try { ecdh.setPrivateKey(d); } catch { continue; }
    return { publicKey: b64u(ecdh.getPublicKey()), privateKey: b64u(d), subject };
  }
}
let cached: Vapid | null = null;
export function vapid(): Vapid | null {
  try { return (cached ??= vapidFor(authSecret())); } catch { return null; } // no AUTH_SECRET (never in production): no notifications
}
export const vapidPublicKey = () => vapid()?.publicKey ?? null;
export const pushReady = () => vapid() !== null;

export async function sendStationPush(station: PushStation, where: string, lines: { name: string; qty: number; note?: string | null }[]) {
  await sendTopic(station, pushPayload(station, where, lines));
}

/** A dish the kitchen finished: tell the floor staff who asked for it. */
export async function sendServedPush(where: string, orderId: string) {
  await sendTopic("SERVE", servedPayload(where, orderId));
}

async function sendTopic(station: PushTopic, message: object) {
  const v = vapid();
  if (!v) return;
  const subs = await prisma.pushSubscription.findMany({ where: { station } });
  if (subs.length === 0) return;
  const payload = JSON.stringify(message);
  const opts = { vapidDetails: { subject: v.subject, publicKey: v.publicKey, privateKey: v.privateKey }, TTL: 600, urgency: "high" as const, timeout: 4000 };
  const dead: string[] = [];
  await Promise.all(subs.map(async (s) => {
    try { await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, opts); }
    catch (e) { const code = (e as { statusCode?: number }).statusCode; if (code === 404 || code === 410) dead.push(s.endpoint); }
  }));
  if (dead.length > 0) await prisma.pushSubscription.deleteMany({ where: { endpoint: { in: dead } } });
}
