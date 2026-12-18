import "server-only";
import { DomainError } from "./errors";
import { currentSession } from "./session";
import type { Actor } from "./audit";
import { pinsEnabled, type Who } from "./staff";

/** The person signed in (by PIN), if any. Shop-password sign-ins have no name. */
export async function currentWho(): Promise<Who | null> {
  const s = await currentSession();
  return s?.staffId && s.name ? { id: s.staffId, name: s.name } : null;
}

/**
 * For sales, cancellations and closing counts: who to record. With staff PINs off, or for the owner
 * signed in with the shop password, nobody (nothing to record). With PINs on, a non-owner who signed in
 * with the old shared staff password must sign in again with a PIN.
 */
export async function whoForAction(): Promise<Who | null> {
  const s = await currentSession();
  if (s?.staffId && s.name) return { id: s.staffId, name: s.name };
  if (s && s.role !== "OWNER" && (await pinsEnabled())) throw new DomainError("NEED_PIN", "ออกจากระบบแล้วเข้าใหม่ด้วย PIN ของคุณ");
  return null;
}

/** Who to write in the audit trail: the PIN person, else "เจ้าของ" for the owner on the shop password (so the line is never anonymous). */
export async function auditActor(): Promise<Actor | null> {
  const s = await currentSession();
  if (!s) return null;
  if (s.staffId && s.name) return { id: s.staffId, name: s.name };
  return { id: null, name: s.role === "OWNER" ? "เจ้าของ" : null };
}
