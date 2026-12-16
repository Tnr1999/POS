import "server-only";
import { cookies } from "next/headers";
import { signData, verifyData } from "@/lib/auth";
import { DomainError } from "./errors";
import { activeStaff, pinsEnabled, stillActive, type Who } from "./staff";

/** "Who is at this till" - a signed cookie, separate from the shop-wide login. */
export const WHO_COOKIE = "pos_who";
const WHO_TTL = 60 * 60 * 12;

export async function rememberWho(who: Who) {
  (await cookies()).set(WHO_COOKIE, await signData({ i: who.id, n: who.name }, WHO_TTL), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: WHO_TTL,
  });
}

export async function forgetWho() {
  (await cookies()).delete(WHO_COOKIE);
}

/** The person signed in on this device, if they are still allowed to be. */
export async function currentWho(): Promise<Who | null> {
  const d = await verifyData((await cookies()).get(WHO_COOKIE)?.value);
  return d?.i ? stillActive(d.i) : null;
}

/**
 * For sales, cancellations and closing counts: with PINs off returns null (nothing to record);
 * with PINs on returns who is signed in, or refuses.
 */
export async function whoForAction(): Promise<Who | null> {
  if (!(await pinsEnabled())) return null;
  const who = await currentWho();
  if (!who) throw new DomainError("NEED_PIN", "ต้องเลือกชื่อและใส่ PIN ก่อน (กด “เปลี่ยน” ข้างชื่อผู้ขายที่มุมบนจอ)");
  return who;
}

/** What the sell screen needs to decide whether to show the PIN keypad. */
export async function tillIdentity(): Promise<{ enabled: boolean; who: Who | null; people: Who[] }> {
  const people = await activeStaff();
  if (people.length === 0) return { enabled: false, who: null, people: [] };
  const d = await verifyData((await cookies()).get(WHO_COOKIE)?.value);
  const who = d?.i ? people.find((p) => p.id === d.i) ?? null : null;
  return { enabled: true, who, people };
}
