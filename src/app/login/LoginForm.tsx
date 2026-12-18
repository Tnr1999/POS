"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { idle } from "@/components/forms";
import { loginAction } from "./actions";

const MAX = 6;
const MIN = 4;
const WRONG = "รหัสผ่านหรือ PIN ไม่ถูกต้อง"; // what the server says for either kind of mistake

/** PIN pad (4–6 digits, the default) or the shop password. Both post the same field to the same action. */
export function LoginForm({ next, names = [] }: { next: string; names?: { id: string; name: string }[] }) {
  const [state, formAction, pending] = useActionState(loginAction, idle);
  const [mode, setMode] = useState<"pin" | "password">("pin");
  const [pin, setPin] = useState("");
  const [who, setWho] = useState<{ id: string; name: string } | null>(null);
  // shake the dots again for every wrong attempt (adjust-state-during-render, not an effect)
  const [seen, setSeen] = useState(state);
  const [shake, setShake] = useState(0);
  if (seen !== state) { setSeen(state); if (state.error) setShake((n) => n + 1); }

  function submit(value: string) {
    if (pending) return;
    const fd = new FormData();
    fd.set("next", next);
    fd.set("password", value);
    if (who) fd.set("who", who.id);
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
    if (mode !== "pin" || (names.length > 0 && !who)) return;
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
      <form action={formAction} className="mt-5 min-h-[22rem] space-y-4 sm:min-h-[26rem] short:mt-0 short:min-h-[19rem] [@media(max-height:599px)_and_(orientation:portrait)]:mt-3 [@media(max-height:599px)_and_(orientation:portrait)]:min-h-0">
        <input type="hidden" name="next" value={next} />
        <div>
          <label htmlFor="password" className="label">รหัสผ่านร้าน</label>
          <input id="password" name="password" type="password" className="field" autoComplete="current-password" autoFocus required />
        </div>
        {error && <p role="alert" className="text-sm font-semibold text-chili-deep">{error}</p>}
        <button type="submit" className="btn btn-brand btn-lg w-full" disabled={pending} aria-busy={pending}>{pending ? "กำลังเข้า…" : "เข้าสู่ระบบ"}</button>
        <button type="button" className="btn btn-quiet w-full" onClick={() => { setMode("pin"); setWho(null); }}>ใช้ PIN แทน</button>
      </form>
    );
  }

  const picking = names.length > 0 && !who;
  if (picking) {
    return (
      <div className="mt-5 min-h-[22rem] sm:min-h-[26rem] short:mt-0 short:min-h-[19rem] [@media(max-height:599px)_and_(orientation:portrait)]:mt-3 [@media(max-height:599px)_and_(orientation:portrait)]:min-h-0">
        <p className="mb-3 text-center font-semibold">แตะชื่อตัวเอง</p>
        <ul className="grid max-h-[22rem] grid-cols-2 gap-2 overflow-y-auto">
          {names.map((n) => (
            <li key={n.id}>
              <button type="button" className="btn !min-h-14 w-full !justify-start gap-2.5 !border-transparent !bg-slip px-3 shadow-[0_1px_2px_rgb(47_39_32/.10)]" onClick={() => { setWho(n); setPin(""); }}>
                <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-wash font-bold text-accent-deep">{n.name.trim().charAt(0)}</span>
                <span className="min-w-0 truncate font-semibold">{n.name}</span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-quiet mx-auto mt-2 w-full max-w-xs" onClick={() => setMode("password")}>ใช้รหัสผ่านร้านแทน</button>
      </div>
    );
  }

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "back"] as const;
  return (
    <div className="mt-5 min-h-[22rem] sm:min-h-[26rem] short:mt-0 short:min-h-[19rem] [@media(max-height:599px)_and_(orientation:portrait)]:mt-3 [@media(max-height:599px)_and_(orientation:portrait)]:min-h-0">
      {who && (
        <div className="mb-3 flex items-center justify-center gap-2">
          <span aria-hidden="true" className="grid h-8 w-8 place-items-center rounded-full bg-brand-wash font-bold text-accent-deep">{who.name.trim().charAt(0)}</span>
          <p className="font-semibold">{who.name} ใส่ PIN</p>
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => { setWho(null); setPin(""); }}>เปลี่ยนคน</button>
        </div>
      )}
      <div key={shake} className={`flex justify-center gap-3.5 ${shake > 0 && error ? "shake" : ""}`} role="img" aria-label={`กรอก PIN แล้ว ${pin.length} หลัก`}>
        {Array.from({ length: MAX }, (_, i) => (
          <span key={i} aria-hidden="true" className={`h-4 w-4 rounded-full border-2 transition-colors ${i < pin.length ? "border-ink bg-ink" : error ? "border-chili" : "border-line-strong"}`} />
        ))}
      </div>
      <p role="alert" className="mt-2 min-h-6 text-center text-sm font-semibold text-chili-deep short:mt-1 short:min-h-5">{error}</p>

      <div className="mx-auto grid max-w-xs grid-cols-3 gap-2 short:gap-1.5">
        {keys.map((k) =>
          k === "clear" ? (
            <button key={k} type="button" className="btn btn-quiet !min-h-14 short:!min-h-11 [@media(max-height:599px)_and_(orientation:portrait)]:!min-h-12 text-base" onClick={() => setPin("")} disabled={pending || pin.length === 0}>ล้าง</button>
          ) : k === "back" ? (
            <button key={k} type="button" className="btn btn-quiet !min-h-14 short:!min-h-11 [@media(max-height:599px)_and_(orientation:portrait)]:!min-h-12 text-xl" onClick={() => setPin((p) => p.slice(0, -1))} disabled={pending || pin.length === 0} aria-label="ลบตัวสุดท้าย">⌫</button>
          ) : (
            <button key={k} type="button" className="btn num display !min-h-14 !border-transparent !bg-slip shadow-[0_1px_2px_rgb(47_39_32/.10)] short:!min-h-11 [@media(max-height:599px)_and_(orientation:portrait)]:!min-h-12 text-2xl" onClick={() => press(k)} disabled={pending}>{k}</button>
          ),
        )}
      </div>

      <button type="button" className="btn btn-brand btn-lg mx-auto mt-3 w-full max-w-xs short:mt-2 short:!min-h-11 [@media(max-height:599px)_and_(orientation:portrait)]:mt-2 [@media(max-height:599px)_and_(orientation:portrait)]:!min-h-12" onClick={() => submit(pin)} disabled={pending || pin.length < MIN} aria-busy={pending}>
        {pending ? "กำลังเข้า…" : "ยืนยัน"}
      </button>
      <button type="button" className="btn btn-quiet mx-auto mt-1 w-full max-w-xs short:mt-0" onClick={() => setMode("password")}>ใช้รหัสผ่านร้านแทน</button>
    </div>
  );
}
