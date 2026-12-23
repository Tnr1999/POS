"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/forms";
import { IconMore, IconPlus } from "@/components/icons";
import { Sheet } from "@/components/Sheet";
import { boothColor } from "@/lib/boothColor";
import { letterOf } from "@/lib/letter";
import { deleteBoothAction, saveBoothAction } from "../actions";

type Booth = { id: string; name: string; prefix: string; active: boolean };

export function BoothForm({ booth, onDone }: { booth?: Booth; onDone?: () => void }) {
  const k = booth?.id ?? "new";
  return (
    <ActionForm action={saveBoothAction} className="grid gap-3" resetOnSuccess={!booth} onSuccess={onDone}>
      {booth && <input type="hidden" name="id" value={booth.id} />}
      {booth?.active && <input type="hidden" name="active" value="on" />}
      <div>
        <label className="label" htmlFor={`bn-${k}`}>ชื่อบูธ</label>
        <input id={`bn-${k}`} name="name" className="field" defaultValue={booth?.name} maxLength={30} placeholder="เช่น บูธข้าว" required />
      </div>
      <div>
        <label className="label" htmlFor={`bp-${k}`}>ตัวอักษรหน้าเลขคิว</label>
        <input id={`bp-${k}`} name="prefix" className="field" defaultValue={booth?.prefix} maxLength={2} placeholder="เช่น A" />
      </div>
      <SubmitButton className="btn btn-brand">{booth ? "บันทึกการแก้ไข" : "เพิ่มบูธ"}</SubmitButton>
    </ActionForm>
  );
}

/** Header button: opens a sheet with the new-booth form. */
export function AddBooth() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-brand" onClick={() => setOpen(true)}><IconPlus width={20} height={20} aria-hidden="true" /> เพิ่มบูธ</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="เพิ่มบูธ">
        <BoothForm onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

export function DeleteBooth({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmButton
      className="btn btn-quiet !text-chili"
      label="ลบบูธนี้"
      title={`ลบบูธ “${name}”?`}
      message="ลบได้เฉพาะบูธที่ยังไม่เคยขาย เมนูของบูธนี้จะกลับไปเป็นเมนูทั้งร้าน ถ้าบูธเคยมีบิลแล้ว ให้ปิดบูธแทน"
      confirmLabel="ลบบูธ"
      onConfirm={() => deleteBoothAction(id)}
    />
  );
}

/** One booth row: [colour bar + queue letter][name + sub][switch][⋯ edit sheet]. */
export function BoothRow({ booth, menuCount }: { booth: Booth; menuCount: number }) {
  const [open, setOpen] = useState(false);
  const c = boothColor(booth.prefix);
  return (
    <li className="card flex min-h-16 items-stretch gap-3 overflow-hidden pr-2">
      <span className="w-1 shrink-0" style={{ background: c }} aria-hidden="true" />
      <span className="num grid w-9 shrink-0 place-items-center self-center rounded-md border border-line-strong text-lg font-bold" aria-hidden="true">{booth.prefix || letterOf(booth.name)}</span>
      <span className="min-w-0 flex-1 self-center py-2">
        <span className={`block truncate font-semibold ${booth.active ? "" : "text-ink-faint line-through"}`}>{booth.name}</span>
        <span className="num block truncate text-sm text-ink-faint">{menuCount} เมนู{booth.prefix ? ` · คิว ${booth.prefix}1, ${booth.prefix}2…` : ""}</span>
      </span>
      <span className="self-center"><BoothSwitch booth={booth} /></span>
      <button type="button" className="btn btn-quiet !min-h-11 !w-11 self-center !p-0" onClick={() => setOpen(true)} aria-label={`จัดการ ${booth.name}`}><IconMore width={22} height={22} /></button>
      <Sheet open={open} onClose={() => setOpen(false)} title={booth.name}>
        <div className="space-y-4">
          <BoothForm booth={booth} onDone={() => setOpen(false)} />
          <div className="border-t border-line pt-3"><DeleteBooth id={booth.id} name={booth.name} /></div>
        </div>
      </Sheet>
    </li>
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
      <span className="hidden text-sm font-medium text-ink-soft sm:inline">{on ? "เปิดขาย" : "ปิดอยู่"}</span>
      <span aria-hidden="true" className={`relative h-8 w-14 rounded-full border transition-colors ${on ? "border-ok bg-ok" : "border-line-strong bg-paper-deep"}`}>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-slip ring-1 ring-black/10 transition-[left] motion-reduce:transition-none ${on ? "left-[1.625rem]" : "left-0.5"}`} />
      </span>
    </button>
  );
}
