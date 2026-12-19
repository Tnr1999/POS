"use server";

import { redirect } from "next/navigation";
import { roleForPassword } from "@/lib/auth";
import { PIN_PATTERN } from "@/lib/pin";
import { hit, resetLimit } from "@/lib/rateLimit";
import type { ActionState } from "@/components/forms";
import { clientIp, endSession, startSession } from "@/server/session";
import { beginStaffSession, pinsEnabled, verifyPin } from "@/server/staff";

export async function loginAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ip = await clientIp();
  const key = `login:${ip}`;
  if (!hit(key, 8, 10 * 60_000)) return { ok: false, error: "ลองผิดหลายครั้งเกินไป รอ 10 นาทีแล้วลองใหม่" };

  const typed = String(fd.get("password") ?? "").trim();
  const username = String(fd.get("username") ?? "").trim();
  // 1. The shop's own passwords (set on the host). The shared staff password stops working once people have PINs.
  const byPassword = username ? null : await roleForPassword(typed);
  const usable = byPassword === "OWNER" || (byPassword === "STAFF" && !(await pinsEnabled()));
  let signedIn = false;
  if (usable && byPassword) {
    await startSession(byPassword);
    signedIn = true;
  } else if (username && PIN_PATTERN.test(typed)) {
    // 2. A person's user name + their own PIN: it says who they are and which side(s) they may open.
    try {
      const p = await verifyPin(username, typed, ip);
      await startSession(p.role, { id: p.id, name: p.name, area: p.area, sid: await beginStaffSession(p.id) });
      signedIn = true;
    } catch {
      /* wrong user or PIN: same message as a wrong password */
    }
  }
  if (!signedIn) return { ok: false, error: "user, PIN หรือรหัสผ่านไม่ถูกต้อง" };

  resetLimit(key);
  const next = String(fd.get("next") ?? "");
  // Only ever bounce back to a path on this site.
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logoutAction() {
  await endSession();
  redirect("/login");
}
