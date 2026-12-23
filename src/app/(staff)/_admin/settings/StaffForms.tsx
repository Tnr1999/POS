"use client";

import { useState } from "react";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/forms";
import { Sheet } from "@/components/Sheet";
import { IconEdit, IconPlus } from "@/components/icons";
import { createStaffAction, deleteStaffAction, resetPinAction, setAccessAction, setUsernameAction, setStaffActiveAction, setStaffDeviceNoAction } from "../actions";

type Person = { id: string; name: string; username: string; active: boolean; role: string; area: string; deviceNo: number | null };

/** One list of what a person may open; "เจ้าของ" always opens everything. */
const ACCESS = [
  { role: "STAFF", area: "EVENT", label: "พนักงาน — เฉพาะออกบูธ" },
  { role: "STAFF", area: "SHOP", label: "พนักงาน — เฉพาะร้านอาหาร" },
  { role: "STAFF", area: "KITCHEN", label: "พนักงานครัว — เห็นเฉพาะคิวครัว" },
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

/** Header button of the staff card: the new-person form opens in a sheet. */
export function AddStaffButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-brand" onClick={() => setOpen(true)}><IconPlus width={20} height={20} aria-hidden="true" /> เพิ่มพนักงาน</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="เพิ่มพนักงาน"><AddStaffForm /></Sheet>
    </>
  );
}

export function AddStaffForm() {
  return (
    <ActionForm action={createStaffAction} resetOnSuccess className="grid gap-3 sm:grid-cols-2">
      <div>
        <label className="mb-1 block text-sm font-medium" htmlFor="st-name">ชื่อที่ขึ้นในรายงาน</label>
        <input id="st-name" name="name" className="field" maxLength={30} required autoComplete="off" />
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium" htmlFor="st-user">user สำหรับล็อกอิน</label>
        <input id="st-user" name="username" className="field" maxLength={20} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="เช่น bee (เว้นว่าง = ตั้งให้เอง)" />
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium" htmlFor="st-pin">PIN 6 หลัก</label>
        <input id="st-pin" name="pin" className="field num" inputMode="numeric" pattern="\d{6}" maxLength={6} required autoComplete="off" />
      </div>
      <div className="sm:col-span-2">
        <label className="mb-1 block text-sm font-medium" htmlFor="st-access">เข้าได้ที่ไหน</label>
        <input type="hidden" name="role" defaultValue="STAFF" />
        <input type="hidden" name="area" defaultValue="EVENT" />
        <AccessSelect id="st-access" role="STAFF" area="EVENT" />
      </div>
      <div className="sm:col-span-2"><SubmitButton className="btn btn-brand w-full sm:w-auto">เพิ่มพนักงาน</SubmitButton></div>
    </ActionForm>
  );
}

const SHORT = (role: string, area: string) => (role === "OWNER" ? "เจ้าของ" : area === "EVENT" ? "ออกบูธ" : area === "SHOP" ? "ร้านอาหาร" : area === "KITCHEN" ? "ครัว" : "ทั้งสองฝั่ง");

/** One line per person; everything else (side, PIN, switch off, delete) lives in the sheet behind "จัดการ". */
export function StaffRow({ p }: { p: Person }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex items-center gap-3 py-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-paper-deep font-bold" aria-hidden="true">{p.name.trim().charAt(0)}</span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-semibold ${p.active ? "" : "text-ink-faint"}`}>{p.name}</span>
        <span className="block truncate text-sm text-ink-soft">{p.username} · {SHORT(p.role, p.area)}{p.deviceNo !== null ? ` · เครื่อง ${p.deviceNo}` : ""}</span>
      </span>
      <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${p.active ? "bg-herb-wash text-ok" : "bg-paper-deep text-ink-soft"}`}>{p.active ? "ใช้งาน" : "ปิดอยู่"}</span>
      <button type="button" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-ink hover:bg-paper-deep" onClick={() => setOpen(true)} aria-label={`จัดการ ${p.name}`}><IconEdit width={20} height={20} aria-hidden="true" /></button>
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
          {(p.area === "EVENT" || p.area === "ALL") && p.active && (
            <section>
              <h3 className="label">เลขเครื่องออกบูธ</h3>
              <p className="mb-2 text-sm text-ink-soft">ใช้นำหน้าเลขคิวตอนเน็ตหลุด (เช่น เครื่อง 2 → 2-01) ผูกกับคนนี้ ไม่ซ้ำกับใคร ล็อกอินที่เครื่องไหนก็ใช้เลขนี้</p>
              <ActionForm action={setStaffDeviceNoAction} className="flex gap-2">
                <input type="hidden" name="id" value={p.id} />
                <select name="deviceNo" aria-label="เลขเครื่อง" className="field min-w-0 flex-1" defaultValue={p.deviceNo ?? ""}>
                  <option value="">ยังไม่กำหนด</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <option key={n} value={n}>เครื่อง {n}</option>)}
                </select>
                <SubmitButton className="btn btn-brand" pendingText="…">บันทึก</SubmitButton>
              </ActionForm>
            </section>
          )}
          <section>
            <h3 className="label">user สำหรับล็อกอิน</h3>
            <ActionForm action={setUsernameAction} className="flex gap-2">
              <input type="hidden" name="id" value={p.id} />
              <label className="sr-only" htmlFor={`un-${p.id}`}>user ของ {p.name}</label>
              <input id={`un-${p.id}`} name="username" className="field min-w-0 flex-1" defaultValue={p.username} maxLength={20} required autoComplete="off" autoCapitalize="none" spellCheck={false} />
              <SubmitButton className="btn btn-brand" pendingText="…">บันทึก</SubmitButton>
            </ActionForm>
          </section>
          <section>
            <h3 className="label">เปลี่ยน PIN</h3>
            <ActionForm action={resetPinAction} resetOnSuccess className="flex gap-2">
              <input type="hidden" name="id" value={p.id} />
              <label className="sr-only" htmlFor={`pin-${p.id}`}>PIN ใหม่ของ {p.name}</label>
              <input id={`pin-${p.id}`} name="pin" className="field num min-w-0 flex-1" inputMode="numeric" pattern="\d{6}" maxLength={6} placeholder="PIN ใหม่ 6 หลัก" required autoComplete="off" />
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
