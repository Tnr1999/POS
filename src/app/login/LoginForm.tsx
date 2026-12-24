"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { idle } from "@/components/forms";
import { loginAction } from "./actions";

const MAX = 6;
const MIN = 6;
const WRONG = "user, PIN หรือรหัสผ่านไม่ถูกต้อง"; // what the server says for either kind of mistake

/** PIN pad (4–6 digits, the default) or the shop password. Both post the same field to the same action. */
export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(loginAction, idle);
  const [mode, setMode] = useState<"pin" | "password">("pin");
  const [pin, setPin] = useState("");
  const [username, setUsername] = useState(() => (typeof window === "undefined" ? "" : window.localStorage.getItem("pos-last-user") ?? ""));
  const [needUser, setNeedUser] = useState(false);
  const [userFocus, setUserFocus] = useState(false); // the digits go to the PIN unless the user field has the cursor
  // shake the dots again for every wrong attempt (adjust-state-during-render, not an effect)
  const [seen, setSeen] = useState(state);
  const [shake, setShake] = useState(0);
  if (seen !== state) { setSeen(state); if (state.error) setShake((n) => n + 1); }

  function submit(value: string) {
    if (pending) return;
    const fd = new FormData();
    fd.set("next", next);
    fd.set("password", value);
    if (mode === "pin") {
      const u = username.trim();
      if (!u) { setNeedUser(true); setPin(""); document.getElementById("username")?.focus(); return; }
      fd.set("username", u);
      try { window.localStorage.setItem("pos-last-user", u); } catch { /* private mode */ }
    }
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

  const error = needUser ? "ใส่ user ก่อน" : state.error && (mode === "pin" && state.error === WRONG ? "user หรือ PIN ไม่ถูกต้อง ลองอีกครั้ง" : state.error);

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
        <button type="button" className="btn btn-quiet w-full" onClick={() => setMode("pin")}>ใช้ PIN แทน</button>
      </form>
    );
  }

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "back"] as const;
  return (
    <div className="mt-5 min-h-[22rem] sm:min-h-[26rem] short:mt-0 short:min-h-[19rem] [@media(max-height:599px)_and_(orientation:portrait)]:mt-3 [@media(max-height:599px)_and_(orientation:portrait)]:min-h-0">
      <div>
        <label htmlFor="username" className="label">user</label>
        <input
          id="username" name="username" className="field" value={username} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          inputMode="text" maxLength={20} placeholder="เช่น bank" enterKeyHint="next"
          onChange={(e) => { setUsername(e.target.value.toLowerCase()); setNeedUser(false); }}
          onFocus={() => setUserFocus(true)} onBlur={() => setUserFocus(false)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} // Enter: on to the PIN
        />
      </div>
      <p className={`mt-4 text-center text-sm font-semibold ${userFocus ? "text-ink-faint" : "text-ink"}`} aria-hidden="true">PIN {userFocus ? "· กด Enter เพื่อไปใส่ PIN" : "· พิมพ์ตัวเลขได้เลย"}</p>
      <div key={shake} className={`mt-2 flex justify-center gap-3.5 rounded-full px-4 py-2 transition-shadow ${!userFocus ? "shadow-[0_0_0_2px_var(--color-line-strong)]" : ""} ${shake > 0 && error ? "shake" : ""}`} role="img" aria-label={`กรอก PIN แล้ว ${pin.length} หลัก`}>
        {Array.from({ length: MAX }, (_, i) => (
          <span key={i} aria-hidden="true" className={`h-6 w-6 rounded-full border-2 transition-colors ${i < pin.length ? "border-ink bg-ink" : error ? "border-chili" : "border-line-strong"}`} />
        ))}
      </div>
      <p role="alert" className="mt-2 min-h-6 text-center text-sm font-semibold text-chili-deep short:mt-1 short:min-h-5">{error}</p>

      <div className="w-full">
      <div className="grid grid-cols-3 gap-2 short:gap-1.5">
        {keys.map((k) =>
          k === "clear" ? (
            <button key={k} type="button" className="btn !bg-paper-deep font-semibold !min-h-[3.75rem] short:!min-h-11 [@media(max-height:599px)_and_(orientation:portrait)]:!min-h-12 text-base" onClick={() => setPin("")} disabled={pending || pin.length === 0}>ล้าง</button>
          ) : k === "back" ? (
            <button key={k} type="button" className="btn !bg-paper-deep font-semibold !min-h-[3.75rem] short:!min-h-11 [@media(max-height:599px)_and_(orientation:portrait)]:!min-h-12 text-xl" onClick={() => setPin((p) => p.slice(0, -1))} disabled={pending || pin.length === 0} aria-label="ลบตัวสุดท้าย">⌫</button>
          ) : (
            <button key={k} type="button" className="btn num display !min-h-[3.75rem] !border-transparent !bg-slip shadow-[0_1px_2px_rgb(47_39_32/.10),0_0_0_1px_rgb(43_33_26/.08)] short:!min-h-11 [@media(max-height:599px)_and_(orientation:portrait)]:!min-h-12 !text-2xl" onClick={() => press(k)} disabled={pending}>{k}</button>
          ),
        )}
      </div>

      <button type="button" className="mx-auto mt-3 flex min-h-11 items-center font-bold underline underline-offset-4" onClick={() => setMode("password")}>ใช้รหัสผ่านร้านแทน</button>
      <p className="mt-2 text-center text-xs text-ink-faint">ลืม user หรือ PIN ให้เจ้าของร้านตั้งใหม่ในหน้า ตั้งค่า</p>
      </div>
    </div>
  );
}
