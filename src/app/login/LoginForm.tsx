"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { loginAction } from "./actions";

export function LoginForm({ next }: { next: string }) {
  return (
    <ActionForm action={loginAction} className="mt-6 space-y-4">
      <input type="hidden" name="next" value={next} />
      <div>
        <label htmlFor="password" className="label">PIN หรือรหัสผ่าน</label>
        <input id="password" name="password" type="password" className="field" autoComplete="current-password" inputMode="text" autoFocus required />
      </div>
      <SubmitButton className="btn btn-brand btn-lg w-full" pendingText="กำลังเข้า…">เข้าสู่ระบบ</SubmitButton>
    </ActionForm>
  );
}
