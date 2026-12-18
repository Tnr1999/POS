/**
 * Signed-cookie auth primitives. Web Crypto only, so the same code runs in the
 * proxy (edge) and in server actions / route handlers (node).
 *
 * Cookie value: base64url(JSON{r,e}) + "." + base64url(HMAC-SHA256(payload))
 *   r = role, e = expiry (unix seconds)
 */

export type Role = "OWNER" | "STAFF";
/** Where a signed-in person may work. Owners always have ALL. KITCHEN = the shop, kitchen queue only (no till, no bills). */
export type Area = "ALL" | "SHOP" | "EVENT" | "KITCHEN";
export type Session = { role: Role; area: Area; staffId: string | null; name: string | null; /** which sign-in of this person the cookie belongs to */ sid?: string | null };
export const SESSION_COOKIE = "pos_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // a week on a shared tablet

const enc = new TextEncoder();

function b64uEncode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64uDecode(text: string): Uint8Array | null {
  try {
    const s = text.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(s + "=".repeat((4 - (s.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

async function hmac(secret: string, data: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, data as BufferSource));
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function authSecret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) {
    throw new Error("AUTH_SECRET is missing or too short (need 16+ characters)");
  }
  return s;
}

/** `who` is set for people who signed in with their own PIN (so the app knows their name and area). */
export async function signSession(
  role: Role,
  secret = authSecret(),
  now = Date.now(),
  who?: { id: string; name: string; area: Area; sid?: string | null },
  ttlSeconds = SESSION_TTL_SECONDS,
): Promise<string> {
  const payload = enc.encode(JSON.stringify({
    r: role, e: Math.floor(now / 1000) + ttlSeconds,
    ...(who ? { a: who.area, i: who.id, n: who.name, ...(who.sid ? { s: who.sid } : {}) } : {}),
  }));
  return `${b64uEncode(payload)}.${b64uEncode(await hmac(secret, payload))}`;
}

export async function verifySessionFull(
  token: string | undefined,
  secret = authSecret(),
  now = Date.now(),
): Promise<Session | null> {
  if (!token) return null;
  const [p, s] = token.split(".");
  if (!p || !s) return null;
  const payload = b64uDecode(p);
  const sig = b64uDecode(s);
  if (!payload || !sig) return null;
  if (!bytesEqual(await hmac(secret, payload), sig)) return null;
  try {
    const { r, e, a, i, n, s: sid } = JSON.parse(new TextDecoder().decode(payload)) as Record<string, unknown>;
    if (typeof e !== "number" || e * 1000 < now) return null;
    if (r !== "OWNER" && r !== "STAFF") return null;
    const area: Area = r === "OWNER" ? "ALL" : a === "SHOP" || a === "EVENT" || a === "KITCHEN" ? a : "ALL";
    return { role: r, area, staffId: typeof i === "string" ? i : null, name: typeof n === "string" ? n : null, ...(typeof sid === "string" ? { sid } : {}) };
  } catch {
    return null;
  }
}

export async function verifySession(token: string | undefined, secret = authSecret(), now = Date.now()): Promise<Role | null> {
  return (await verifySessionFull(token, secret, now))?.role ?? null;
}

/** May this session work in `area`? (ALL-area people, and owners, may work anywhere.) */
export function canWorkIn(have: Area, area: "SHOP" | "EVENT"): boolean {
  return have === "ALL" || have === area || (have === "KITCHEN" && area === "SHOP");
}

/** Pages and feeds a kitchen-only person may open (everything else of the shop sends them back to the queue). */
export function kitchenMayOpen(pathname: string): boolean {
  return pathname === "/shop/kitchen" || pathname.startsWith("/shop/kitchen/") || pathname === "/api/live/kitchen";
}

/** Which area a path belongs to, if any - used by the proxy to keep people out of the side they don't have. */
export function areaOfPath(pathname: string): "SHOP" | "EVENT" | null {
  if (pathname === "/shop" || pathname.startsWith("/shop/") || pathname === "/api/live/pos" || pathname === "/api/live/kitchen") return "SHOP";
  if (pathname === "/event" || pathname.startsWith("/event/") || pathname.startsWith("/api/live/booth/")) return "EVENT";
  return null;
}

/**
 * Compare a typed password with the configured one without leaking where they
 * differ (both sides are HMACed first, so lengths are equal and the compare is
 * constant-time).
 */
export async function passwordMatches(typed: string, expected: string | undefined, secret = authSecret()): Promise<boolean> {
  if (!expected) return false;
  const a = await hmac(secret, enc.encode(typed));
  const b = await hmac(secret, enc.encode(expected));
  return bytesEqual(a, b);
}

/** Which role (if any) a typed password unlocks. Owner wins if both match. */
export async function roleForPassword(typed: string): Promise<Role | null> {
  if (!typed) return null;
  const owner = process.env.OWNER_PASSWORD ?? process.env.ADMIN_PASSWORD;
  if (await passwordMatches(typed, owner)) return "OWNER";
  if (await passwordMatches(typed, process.env.STAFF_PASSWORD)) return "STAFF";
  return null;
}

export function canAccess(have: Role | null, need: Role): boolean {
  if (!have) return false;
  return need === "STAFF" ? true : have === "OWNER";
}

