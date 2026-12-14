"use server";

import { redirect } from "next/navigation";
import { roleForPassword } from "@/lib/auth";
import { hit, resetLimit } from "@/lib/rateLimit";
import type { ActionState } from "@/components/forms";
import { clientIp, endSession, startSession } from "@/server/session";

export async function loginAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const ip = await clientIp();
  const key = `login:${ip}`;
  if (!hit(key, 8, 10 * 60_000)) return { ok: false, error: "ลองผิดหลายครั้งเกินไป รอ 10 นาทีแล้วลองใหม่" };

  const role = await roleForPassword(String(fd.get("password") ?? ""));
  if (!role) return { ok: false, error: "รหัสผ่านไม่ถูกต้อง" };

  resetLimit(key);
  await startSession(role);
  const next = String(fd.get("next") ?? "");
  // Only ever bounce back to a path on this site.
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/pos");
}

export async function logoutAction() {
  await endSession();
  redirect("/login");
}
