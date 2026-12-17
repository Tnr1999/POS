"use client";

import { useFormStatus } from "react-dom";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/forms";
import { deleteBoothAction, saveBoothAction } from "../actions";

type Booth = { id: string; name: string; prefix: string; active: boolean };

export function BoothForm({ booth }: { booth?: Booth }) {
  const k = booth?.id ?? "new";
  return (
    <ActionForm action={saveBoothAction} className="grid gap-3 sm:grid-cols-2" resetOnSuccess={!booth}>
      {booth && <input type="hidden" name="id" value={booth.id} />}
      <div>
        <label className="label" htmlFor={`bn-${k}`}>ชื่อบูธ</label>
        <input id={`bn-${k}`} name="name" className="field" defaultValue={booth?.name} maxLength={30} placeholder="เช่น บูธข้าว" required />
      </div>
      <div>
        <label className="label" htmlFor={`bp-${k}`}>ตัวอักษรหน้าเลขคิว</label>
        <input id={`bp-${k}`} name="prefix" className="field" defaultValue={booth?.prefix} maxLength={2} placeholder="เช่น A" />
      </div>
      {booth && (
        <label className="flex min-h-12 items-center gap-3 sm:col-span-2">
          <input type="checkbox" name="active" defaultChecked={booth.active} className="h-6 w-6 accent-[var(--color-brand)]" /> เปิดใช้งาน
        </label>
      )}
      <div className="sm:col-span-2">
        <SubmitButton className="btn btn-brand">{booth ? "บันทึกการแก้ไข" : "เพิ่มบูธ"}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function DeleteBooth({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmButton
      className="btn btn-quiet btn-sm"
      label="ลบบูธนี้"
      title={`ลบบูธ “${name}”?`}
      message="ลบได้เฉพาะบูธที่ยังไม่เคยขาย เมนูของบูธนี้จะกลับไปเป็นเมนูทั้งร้าน ถ้าบูธเคยมีบิลแล้ว ให้เอาติ๊ก “เปิดใช้งาน” ออกแทน"
      confirmLabel="ลบบูธ"
      onConfirm={() => deleteBoothAction(id)}
    />
  );
}

/** One-tap open/closed for a booth, straight from the list. Posts the same save action as the full form. */
export function BoothSwitch({ booth }: { booth: Booth }) {
  return (
    <ActionForm action={saveBoothAction} className="contents" successText={booth.active ? "ปิดบูธแล้ว" : "เปิดบูธแล้ว"}>
      <input type="hidden" name="id" value={booth.id} />
      <input type="hidden" name="name" value={booth.name} />
      <input type="hidden" name="prefix" value={booth.prefix} />
      {!booth.active && <input type="hidden" name="active" value="on" />}
      <SwitchButton on={booth.active} label={booth.name} />
    </ActionForm>
  );
}

function SwitchButton({ on, label }: { on: boolean; label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" role="switch" aria-checked={on} aria-label={label} aria-disabled={pending} onClick={(e) => { if (pending) e.preventDefault(); }} className={`group flex min-h-11 items-center gap-2 px-1 ${pending ? "opacity-60" : ""}`}>
      <span className="text-sm font-medium text-ink-soft">{on ? "เปิดขาย" : "ปิดอยู่"}</span>
      <span aria-hidden="true" className={`relative h-8 w-14 rounded-full border transition-colors ${on ? "border-ok bg-ok" : "border-bd bg-paper-deep"}`}>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-slip shadow-none ring-1 ring-black/10 transition-all ${on ? "left-[1.625rem]" : "left-0.5"}`} />
      </span>
    </button>
  );
}
