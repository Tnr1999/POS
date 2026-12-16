import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, canAccess, signSession, verifySession, type Role } from "@/lib/auth";

export async function currentRole(): Promise<Role | null> {
  const jar = await cookies();
  return verifySession(jar.get(SESSION_COOKIE)?.value);
}

/** For pages/layouts/actions: send visitors without the right role elsewhere. */
export async function requireRole(need: Role): Promise<Role> {
  const role = await currentRole();
  if (!role) redirect("/login");
  if (!canAccess(role, need)) redirect("/pos");
  return role;
}

/** For route handlers: no redirects, just a yes/no. */
export async function hasRole(need: Role): Promise<boolean> {
  return canAccess(await currentRole(), need);
}

export async function startSession(role: Role) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, await signSession(role), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}
