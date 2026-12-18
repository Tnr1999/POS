"use server";

import { redirect } from "next/navigation";
import { roleForPassword } from "@/lib/auth";
import { PIN_PATTERN } from "@/lib/pin";
import { hit, resetLimit } from "@/lib/rateLimit";
import type { ActionState } from "@/components/forms";
import { clientIp, endSession, startSession } from "@/server/session";
import { pinsEnabled, verifyPin } from "@/server/staff";

export async function loginAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ip = await clientIp();
  const key = `login:${ip}`;
  if (!hit(key, 8, 10 * 60_000)) return { ok: false, error: "ลองผิดหลายครั้งเกินไป รอ 10 นาทีแล้วลองใหม่" };

  const typed = String(fd.get("password") ?? "").trim();
  // 1. The shop's own passwords (set on the host). The shared staff password stops working once people have PINs.
  const byPassword = await roleForPassword(typed);
  const usable = byPassword === "OWNER" || (byPassword === "STAFF" && !(await pinsEnabled()));
  // Optional: the person tapped their own name first. A PIN that belongs to someone else is then refused.
  const who = String(fd.get("who") ?? "");
  let signedIn = false;
  if (usable && byPassword) {
    await startSession(byPassword);
    signedIn = true;
  } else if (PIN_PATTERN.test(typed)) {
    // 2. A person's own PIN: it says who they are and which side(s) they may open.
    try {
      const p = await verifyPin(typed, ip);
      if (who && p.id !== who) throw new Error("wrong person");
      await startSession(p.role, { id: p.id, name: p.name, area: p.area });
      signedIn = true;
    } catch {
      /* wrong PIN: same message as a wrong password */
    }
  }
  if (!signedIn) return { ok: false, error: "รหัสผ่านหรือ PIN ไม่ถูกต้อง" };

  resetLimit(key);
  const next = String(fd.get("next") ?? "");
  // Only ever bounce back to a path on this site.
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logoutAction() {
  await endSession();
  redirect("/login");
}
