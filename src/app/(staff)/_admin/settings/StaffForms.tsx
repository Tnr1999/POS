"use client";

import { ActionForm, ConfirmButton, SubmitButton } from "@/components/forms";
import { createStaffAction, resetPinAction, setAccessAction, setStaffActiveAction } from "../actions";

type Person = { id: string; name: string; active: boolean; role: string; area: string };

/** One list of what a person may open; "เจ้าของ" always opens everything. */
const ACCESS = [
  { role: "STAFF", area: "EVENT", label: "พนักงาน — เฉพาะออกบูธ" },
  { role: "STAFF", area: "SHOP", label: "พนักงาน — เฉพาะร้านอาหาร" },
  { role: "STAFF", area: "ALL", label: "พนักงาน — ทั้งสองฝั่ง" },
  { role: "OWNER", area: "ALL", label: "เจ้าของ — ทุกอย่าง รวมรายงานและตั้งค่า" },
] as const;
const accessLabel = (role: string, area: string) => (ACCESS.find((a) => a.role === role && (role === "OWNER" || a.area === area)) ?? ACCESS[2]).label;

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

export function StaffRow({ p }: { p: Person }) {
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <span className={`min-w-0 flex-1 font-medium ${p.active ? "" : "text-ink-faint line-through"}`}>{p.name}{!p.active && <span className="ml-2 text-xs font-semibold no-underline">(ปิดอยู่)</span>}</span>
      {p.active && (
        <ActionForm action={setAccessAction} className="flex items-center gap-2">
          <input type="hidden" name="id" value={p.id} />
          <input type="hidden" name="role" defaultValue={p.role} />
          <input type="hidden" name="area" defaultValue={p.area} />
          <AccessSelect id={`ac-${p.id}`} role={p.role} area={p.area} />
          <SubmitButton className="btn btn-sm" pendingText="…">บันทึกสิทธิ์</SubmitButton>
        </ActionForm>
      )}
      {!p.active && <span className="text-xs text-ink-faint">{accessLabel(p.role, p.area)}</span>}
      {p.active && (
        <ActionForm action={resetPinAction} resetOnSuccess className="flex items-center gap-2">
          <input type="hidden" name="id" value={p.id} />
          <label className="sr-only" htmlFor={`pin-${p.id}`}>PIN ใหม่ของ {p.name}</label>
          <input id={`pin-${p.id}`} name="pin" className="field num w-28" inputMode="numeric" pattern="\d{4,6}" maxLength={6} placeholder="PIN ใหม่" required autoComplete="off" />
          <SubmitButton className="btn btn-sm" pendingText="…">เปลี่ยน PIN</SubmitButton>
        </ActionForm>
      )}
      {p.active ? (
        <ConfirmButton
          label="ปิดการใช้งาน" title={`ปิด ${p.name}?`}
          message="คนนี้จะเข้าขายไม่ได้อีก ประวัติการขายเดิมยังอยู่ครบ เปิดกลับมาได้ภายหลัง" confirmLabel="ปิดการใช้งาน"
          onConfirm={() => setStaffActiveAction(p.id, false)}
        />
      ) : (
        <button className="btn btn-sm" onClick={() => void setStaffActiveAction(p.id, true)}>เปิดใช้งานอีกครั้ง</button>
      )}
    </li>
  );
}
