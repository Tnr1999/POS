"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { idle } from "@/components/forms";
import { loginAction } from "./actions";

const MAX = 6;
const MIN = 4;
const WRONG = "รหัสผ่านหรือ PIN ไม่ถูกต้อง"; // what the server says for either kind of mistake

/** PIN pad (4–6 digits, the default) or the shop password. Both post the same field to the same action. */
export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(loginAction, idle);
  const [mode, setMode] = useState<"pin" | "password">("pin");
  const [pin, setPin] = useState("");

  function submit(value: string) {
    if (pending) return;
    const fd = new FormData();
    fd.set("next", next);
    fd.set("password", value);
    startTransition(() => formAction(fd));
    setPin(""); // a wrong PIN starts over; a right one navigates away
  }
  function press(d: string) {
    if (pending || pin.length >= MAX) return;
    const v = pin + d;
    setPin(v);
    if (v.length === MAX) submit(v);
  }

  // a physical keyboard works too (tablets with a cover, desktops)
  useEffect(() => {
    if (mode !== "pin") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") setPin((p) => p.slice(0, -1));
      else if (e.key === "Enter" && pin.length >= MIN) submit(pin);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const error = state.error && (mode === "pin" && state.error === WRONG ? "PIN ไม่ถูกต้อง ลองอีกครั้ง" : state.error);

  if (mode === "password") {
    return (
      <form action={formAction} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={next} />
        <div>
          <label htmlFor="password" className="label">รหัสผ่านร้าน</label>
          <input id="password" name="password" type="password" className="field" autoComplete="current-password" autoFocus required />
        </div>
        {error && <p role="alert" className="text-sm font-semibold text-chili-deep">{error}</p>}
        <button type="submit" className="btn btn-brand btn-lg w-full" disabled={pending} aria-busy={pending}>{pending ? "กำลังเข้า…" : "เข้าสู่ระบบ"}</button>
        <button type="button" className="btn btn-quiet w-full" onClick={() => setMode("pin")}>ใช้ PIN แทน</button>
      </form>
    );
  }

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "back"] as const;
  return (
    <div className="mt-6">
      <div className="flex justify-center gap-3" role="img" aria-label={`กรอก PIN แล้ว ${pin.length} หลัก`}>
        {Array.from({ length: MAX }, (_, i) => (
          <span key={i} aria-hidden="true" className={`h-4 w-4 rounded-full border-2 transition-colors ${i < pin.length ? "border-brand bg-brand" : "border-bd"}`} />
        ))}
      </div>
      <p role="alert" className="mt-3 min-h-6 text-center text-sm font-semibold text-chili-deep">{error}</p>

      <div className="mx-auto mt-2 grid max-w-xs grid-cols-3 gap-3">
        {keys.map((k) =>
          k === "clear" ? (
            <button key={k} type="button" className="btn btn-quiet !min-h-16 text-base" onClick={() => setPin("")} disabled={pending || pin.length === 0}>ล้าง</button>
          ) : k === "back" ? (
            <button key={k} type="button" className="btn btn-quiet !min-h-16 text-xl" onClick={() => setPin((p) => p.slice(0, -1))} disabled={pending || pin.length === 0} aria-label="ลบตัวสุดท้าย">⌫</button>
          ) : (
            <button key={k} type="button" className="btn num display !min-h-16 text-2xl" onClick={() => press(k)} disabled={pending}>{k}</button>
          ),
        )}
      </div>

      <button type="button" className="btn btn-brand btn-lg mx-auto mt-5 w-full max-w-xs" onClick={() => submit(pin)} disabled={pending || pin.length < MIN} aria-busy={pending}>
        {pending ? "กำลังเข้า…" : "ยืนยัน"}
      </button>
      <button type="button" className="btn btn-quiet mx-auto mt-2 w-full max-w-xs" onClick={() => setMode("password")}>ใช้รหัสผ่านร้านแทน</button>
    </div>
  );
}
