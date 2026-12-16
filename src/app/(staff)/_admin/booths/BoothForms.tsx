"use client";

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
        <SubmitButton className="btn btn-ink">{booth ? "บันทึกการแก้ไข" : "เพิ่มบูธ"}</SubmitButton>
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
