import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  SESSION_COOKIE, SESSION_TTL_SECONDS, canAccess, canWorkIn, signSession, verifySessionFull,
  type Area, type Role, type Session,
} from "@/lib/auth";
import { stillActive } from "./staff";

/** Seconds a PIN sign-in lasts: a shift, not a week, because tablets get passed around. */
const STAFF_TTL_SECONDS = 60 * 60 * 12;

/**
 * Who is signed in. A person who signed in with a PIN is checked against the database each time, so
 * switching them off (or changing what they may open) takes effect at once.
 */
export async function currentSession(): Promise<Session | null> {
  const jar = await cookies();
  const s = await verifySessionFull(jar.get(SESSION_COOKIE)?.value);
  if (!s || !s.staffId) return s;
  const p = await stillActive(s.staffId, s.sid); // also false once a newer sign-in on another device replaced this one
  if (!p) return null;
  return { role: p.role, area: p.role === "OWNER" ? "ALL" : p.area, staffId: p.id, name: p.name };
}

/**
 * A sign-in that a newer login on another device has replaced, but whose cookie is still genuine and whose person is still active.
 * Only for letting a device hand in sales it made offline before it heard about the newer login: never for anything else.
 */
export async function replacedSession(): Promise<Session | null> {
  const jar = await cookies();
  const s = await verifySessionFull(jar.get(SESSION_COOKIE)?.value);
  if (!s || !s.staffId) return null;
  if (await stillActive(s.staffId, s.sid)) return null; // still the current sign-in: not "replaced"
  const p = await stillActive(s.staffId, s.sid, true);
  return p ? { role: p.role, area: p.role === "OWNER" ? "ALL" : p.area, staffId: p.id, name: p.name } : null;
}

export async function currentRole(): Promise<Role | null> {
  return (await currentSession())?.role ?? null;
}

/** For pages/layouts/actions: send visitors without the right role (or without access to `area`) elsewhere. */
export async function requireRole(need: Role, area?: "SHOP" | "EVENT"): Promise<Role> {
  const s = await currentSession();
  if (!s) redirect("/login");
  if (!canAccess(s.role, need) || (area && !canWorkIn(s.area, area))) redirect("/");
  return s.role;
}

/** The till, bills and payments are not for the kitchen-only role (it may only move dishes along). */
export async function denyKitchen(): Promise<void> {
  const s = await currentSession();
  if (s?.area === "KITCHEN") redirect("/shop/kitchen");
}

/** For route handlers: no redirects, just a yes/no. */
export async function hasRole(need: Role, area?: "SHOP" | "EVENT"): Promise<boolean> {
  const s = await currentSession();
  return !!s && canAccess(s.role, need) && (!area || canWorkIn(s.area, area));
}

type Who = { id: string; name: string; area?: Area; sid?: string | null };

export async function startSession(role: Role, who?: Who) {
  const area: Area = who?.area ?? "ALL";
  const jar = await cookies();
  jar.set(SESSION_COOKIE, await signSession(role, undefined, Date.now(), who ? { id: who.id, name: who.name, area, sid: who.sid } : undefined, who ? STAFF_TTL_SECONDS : SESSION_TTL_SECONDS), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: who ? STAFF_TTL_SECONDS : SESSION_TTL_SECONDS,
  });
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}
