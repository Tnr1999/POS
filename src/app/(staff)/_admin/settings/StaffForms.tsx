"use client";

import { useState } from "react";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/forms";
import { Sheet } from "@/components/Sheet";
import { letterOf } from "@/lib/letter";
import { createStaffAction, deleteStaffAction, resetPinAction, setAccessAction, setStaffActiveAction } from "../actions";

type Person = { id: string; name: string; active: boolean; role: string; area: string };

/** One list of what a person may open; "เจ้าของ" always opens everything. */
const ACCESS = [
  { role: "STAFF", area: "EVENT", label: "พนักงาน — เฉพาะออกบูธ" },
  { role: "STAFF", area: "SHOP", label: "พนักงาน — เฉพาะร้านอาหาร" },
  { role: "STAFF", area: "ALL", label: "พนักงาน — ทั้งสองฝั่ง" },
  { role: "OWNER", area: "ALL", label: "เจ้าของ — ทุกอย่าง รวมรายงานและตั้งค่า" },
] as const;

/** The access dropdown posts "ROLE:AREA"; these two selects keep role and area as separate fields for the action. */
function AccessSelect({ id, role, area }: { id: string; role: string; area: string }) {
  return (
    <select
      id={id} aria-label="สิทธิ์" className="field"
      defaultValue={`${role}:${role === "OWNER" ? "ALL" : area}`}
      onChange={(e) => {
        const [r, a] = e.target.value.split(":");
        const f = e.target.form!;
        (f.elements.namedItem("role") as HTMLInputElement).value = r;
        (f.elements.namedItem("area") as HTMLInputElement).value = a;
      }}
    >
      {ACCESS.map((a) => <option key={a.label} value={`${a.role}:${a.area}`}>{a.label}</option>)}
    </select>
  );
}

export function AddStaffForm() {
  return (
    <ActionForm action={createStaffAction} resetOnSuccess className="flex flex-wrap items-end gap-3">
      <div className="min-w-40 flex-1">
        <label className="mb-1 block text-sm font-medium" htmlFor="st-name">ชื่อที่ขึ้นในรายงาน</label>
        <input id="st-name" name="name" className="field" maxLength={30} required autoComplete="off" />
      </div>
      <div className="w-36">
        <label className="mb-1 block text-sm font-medium" htmlFor="st-pin">PIN 4–6 หลัก</label>
        <input id="st-pin" name="pin" className="field num" inputMode="numeric" pattern="\d{4,6}" maxLength={6} required autoComplete="off" />
      </div>
      <div className="min-w-60 flex-1">
        <label className="mb-1 block text-sm font-medium" htmlFor="st-access">เข้าได้ที่ไหน</label>
        <input type="hidden" name="role" defaultValue="STAFF" />
        <input type="hidden" name="area" defaultValue="EVENT" />
        <AccessSelect id="st-access" role="STAFF" area="EVENT" />
      </div>
      <SubmitButton className="btn btn-brand">เพิ่มพนักงาน</SubmitButton>
    </ActionForm>
  );
}

const SHORT = (role: string, area: string) => (role === "OWNER" ? "เจ้าของ" : area === "EVENT" ? "ออกบูธ" : area === "SHOP" ? "ร้านอาหาร" : "ทั้งสองฝั่ง");

/** One line per person; everything else (side, PIN, switch off, delete) lives in the sheet behind "จัดการ". */
export function StaffRow({ p }: { p: Person }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-wash font-semibold text-brand" aria-hidden="true">{letterOf(p.name)}</span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-medium ${p.active ? "" : "text-ink-faint line-through"}`}>{p.name}</span>
        <span className="mt-0.5 flex gap-1.5 text-xs font-semibold">
          <span className="rounded-full bg-paper-deep px-2 py-0.5 text-ink-soft">{SHORT(p.role, p.area)}</span>
          {!p.active && <span className="rounded-full bg-chili-wash px-2 py-0.5 text-chili-deep">ปิดอยู่</span>}
        </span>
      </span>
      <button className="btn btn-sm" onClick={() => setOpen(true)}>จัดการ</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={p.name}>
        <div className="space-y-6">
          <section>
            <h3 className="label">เข้าได้ที่ไหน</h3>
            <ActionForm action={setAccessAction} className="flex gap-2">
              <input type="hidden" name="id" value={p.id} />
              <input type="hidden" name="role" defaultValue={p.role} />
              <input type="hidden" name="area" defaultValue={p.area} />
              <div className="min-w-0 flex-1"><AccessSelect id={`ac-${p.id}`} role={p.role} area={p.area} /></div>
              <SubmitButton className="btn btn-brand" pendingText="…">บันทึก</SubmitButton>
            </ActionForm>
          </section>
          <section>
            <h3 className="label">เปลี่ยน PIN</h3>
            <ActionForm action={resetPinAction} resetOnSuccess className="flex gap-2">
              <input type="hidden" name="id" value={p.id} />
              <label className="sr-only" htmlFor={`pin-${p.id}`}>PIN ใหม่ของ {p.name}</label>
              <input id={`pin-${p.id}`} name="pin" className="field num min-w-0 flex-1" inputMode="numeric" pattern="\d{4,6}" maxLength={6} placeholder="PIN ใหม่ 4–6 หลัก" required autoComplete="off" />
              <SubmitButton className="btn btn-brand" pendingText="…">เปลี่ยน</SubmitButton>
            </ActionForm>
          </section>
          <section className="flex flex-wrap gap-2 border-t border-line pt-4">
            {p.active ? (
              <ConfirmButton
                label="ปิดการใช้งาน" title={`ปิด ${p.name}?`}
                message="คนนี้จะเข้าระบบไม่ได้และหลุดทันที ประวัติเดิมอยู่ครบ เปิดกลับมาได้ภายหลัง" confirmLabel="ปิดการใช้งาน"
                onConfirm={() => setStaffActiveAction(p.id, false)}
              />
            ) : (
              <button className="btn btn-sm" onClick={() => void setStaffActiveAction(p.id, true)}>เปิดใช้งานอีกครั้ง</button>
            )}
            <ConfirmButton
              className="btn btn-danger btn-sm" label="ลบพนักงาน" title={`ลบ ${p.name}?`}
              message="ลบออกถาวร เข้าระบบไม่ได้อีก ชื่อในบิลและประวัติที่ผ่านมายังอยู่ แต่เปิดกลับมาไม่ได้ ต้องเพิ่มใหม่ ถ้าแค่ไม่ให้เข้าชั่วคราว ใช้ “ปิดการใช้งาน” แทน" confirmLabel="ลบถาวร"
              onConfirm={() => deleteStaffAction(p.id)}
            />
          </section>
        </div>
      </Sheet>
    </li>
  );
}
