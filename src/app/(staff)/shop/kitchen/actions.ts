"use server";

import { prisma } from "@/server/db";
import { requireRole } from "@/server/session";
import { parseSubscription } from "@/lib/push";

/** This device asks to be told about new orders for one station. Kitchen people may; only the restaurant side, never the booth. */
export async function savePushAction(sub: unknown, station: unknown): Promise<{ ok: boolean }> {
  await requireRole("STAFF", "SHOP");
  const s = parseSubscription(sub);
  if (!s || (station !== "KITCHEN" && station !== "BAR" && station !== "SERVE")) return { ok: false };
  await prisma.pushSubscription.upsert({ where: { endpoint: s.endpoint }, create: { ...s, station }, update: { p256dh: s.p256dh, auth: s.auth, station } });
  return { ok: true };
}

export async function removePushAction(endpoint: unknown): Promise<{ ok: boolean }> {
  await requireRole("STAFF", "SHOP");
  if (typeof endpoint !== "string") return { ok: false };
  await prisma.pushSubscription.deleteMany({ where: { endpoint } });
  return { ok: true };
}
