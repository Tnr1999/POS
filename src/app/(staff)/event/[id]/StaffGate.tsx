"use client";

import { useState, useTransition } from "react";
import { Sheet } from "@/components/Sheet";
import { useToast } from "@/components/Toast";
import { VOID_REASONS } from "@/lib/voidReasons";
import { signInStaffAction } from "../actions";

export type Person = { id: string; name: string };

/**
 * Full-screen "who are you?" shown while staff PINs are on and nobody is signed in:
 * tap your name, then key in your PIN. It cannot be dismissed - selling needs a person.
 */
export function StaffGate({ people, onSignedIn }: { people: Person[]; onSignedIn: (p: Person) => void }) {
  const [who, setWho] = useState<Person | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const press = (d: string) => { setError(null); setPin((p) => (p.length < 6 ? p + d : p)); };
  const submit = () => {
    if (!who || pin.length < 4) return;
    start(async () => {
      const r = await signInStaffAction(who.id, pin);
      if (r.ok) onSignedIn(who);
      else { setError(r.error); setPin(""); }
    });
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-paper p-4" role="dialog" aria-modal="true" aria-label="เลือกชื่อผู้ขาย">
      <div className="card w-full max-w-sm p-6">
        {!who ? (
          <>
            <h2 className="display text-2xl font-semibold">ใครขายอยู่?</h2>
            <p className="mt-1 text-sm text-ink-soft">เลือกชื่อของคุณ แล้วใส่ PIN</p>
            <ul className="mt-5 grid gap-3">
              {people.map((p) => (
                <li key={p.id}><button className="btn btn-lg w-full justify-start" onClick={() => { setWho(p); setPin(""); setError(null); }}>{p.name}</button></li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <h2 className="display text-2xl font-semibold">{who.name}</h2>
            <p className="mt-1 text-sm text-ink-soft">ใส่ PIN 4–6 หลัก</p>
            <p className="num display mt-4 flex h-14 items-center justify-center rounded-xl bg-paper-deep text-3xl tracking-[.5em]" aria-live="polite" aria-label={`ใส่แล้ว ${pin.length} หลัก`}>
              {pin ? "•".repeat(pin.length) : <span className="text-base tracking-normal text-ink-faint">PIN</span>}
            </p>
            {error && <p role="alert" className="mt-2 text-center text-sm font-semibold text-chili-deep">{error}</p>}
            <div className="mt-4 grid grid-cols-3 gap-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                <button key={d} className="btn btn-lg num text-2xl" onClick={() => press(d)} disabled={pending}>{d}</button>
              ))}
              <button className="btn btn-lg" onClick={() => { setWho(null); setPin(""); setError(null); }} disabled={pending} aria-label="เปลี่ยนชื่อ">ชื่ออื่น</button>
              <button className="btn btn-lg num text-2xl" onClick={() => press("0")} disabled={pending}>0</button>
              <button className="btn btn-lg" onClick={() => setPin((p) => p.slice(0, -1))} disabled={pending || !pin} aria-label="ลบหลักล่าสุด">⌫</button>
            </div>
            <button className="btn btn-brand btn-lg mt-3 w-full" onClick={submit} disabled={pending || pin.length < 4}>{pending ? "กำลังตรวจ…" : "เข้าสู่การขาย"}</button>
          </>
        )}
      </div>
    </div>
  );
}

/** Cancelling a paid bill: pick why (it goes in the history), then confirm. */
export function VoidSheet({ open, onClose, label, total, onConfirm }: {
  open: boolean; onClose: () => void; label: string; total: string;
  onConfirm: (reason: string) => Promise<{ ok: boolean; error?: string; message?: string }>;
}) {
  const [reason, setReason] = useState<string>("");
  const [other, setOther] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();
  const why = reason === "อื่นๆ" ? other.trim() : reason;

  return (
    <Sheet
      open={open}
      onClose={() => !pending && onClose()}
      title={`ยกเลิกบิล ${label}?`}
      footer={
        <div className="flex gap-3">
          <button className="btn btn-lg flex-1" onClick={onClose} disabled={pending}>ไม่ทำ</button>
          <button
            className="btn btn-danger-solid btn-lg flex-1"
            disabled={pending || !why}
            onClick={() => start(async () => {
              const r = await onConfirm(why);
              if (!r.ok) { setError(r.error ?? "ทำรายการไม่สำเร็จ"); return; }
              toast(r.message ?? "เรียบร้อย");
              onClose();
            })}
          >{pending ? "กำลังทำ…" : "ยกเลิกบิล"}</button>
        </div>
      }
    >
      <p>คืนเงิน ฿{total} ให้ลูกค้า บิลนี้จะไม่ถูกนับในยอดขาย และสต็อกที่ตัดไปจะกลับคืน</p>
      <p className="mt-4 text-sm font-medium">เหตุผล</p>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="เหตุผลที่ยกเลิก">
        {[...VOID_REASONS, "อื่นๆ"].map((r) => (
          <button key={r} className="chip" aria-pressed={reason === r} onClick={() => { setReason(r); setError(null); }}>{r}</button>
        ))}
      </div>
      {reason === "อื่นๆ" && (
        <div className="mt-3">
          <label className="sr-only" htmlFor="void-other">เหตุผลอื่นๆ</label>
          <input id="void-other" className="field" maxLength={100} placeholder="พิมพ์เหตุผลสั้นๆ" value={other} onChange={(e) => setOther(e.target.value)} />
        </div>
      )}
      {error && <p role="alert" className="mt-3 font-bold text-chili-deep">{error}</p>}
    </Sheet>
  );
}
