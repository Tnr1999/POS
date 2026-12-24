"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/forms";
import { IconPlus } from "@/components/icons";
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
      className="btn w-full !border-chili !text-chili"
      label="ลบบูธนี้"
      title={`ลบบูธ “${name}”?`}
      message="ลบได้เฉพาะบูธที่ยังไม่เคยขาย เมนูของบูธนี้จะกลับไปเป็นเมนูทั้งร้าน ถ้าบูธเคยมีบิลแล้ว ให้ปิดบูธแทน"
      confirmLabel="ลบบูธ"
      onConfirm={() => deleteBoothAction(id)}
    />
  );
}

/**
 * The booth list (design: a list card, and on wide screens the "แก้ไขบูธ" panel beside it). On a phone a tap opens the same
 * form in a sheet instead.
 */
export function BoothsManager({ booths }: { booths: (Booth & { menuCount: number })[] }) {
  const [sel, setSel] = useState<string | null>(booths[0]?.id ?? null);
  const [sheet, setSheet] = useState(false);
  const cur = booths.find((b) => b.id === sel) ?? booths[0] ?? null;
  const pick = (id: string) => {
    setSel(id);
    if (!window.matchMedia("(min-width: 1024px)").matches) setSheet(true);
  };
  if (booths.length === 0) return <p className="card px-4 py-8 text-center text-ink-faint">ยังไม่มีบูธ</p>;
  return (
    <div className="grid items-start gap-3 md:gap-4 lg:grid-cols-[minmax(0,1fr)_25rem]">
      <ul className="card divide-y divide-line overflow-hidden p-1">
        {booths.map((b) => {
          const on = cur?.id === b.id;
          const c = boothColor(b.prefix);
          return (
            <li key={b.id} className={`flex min-h-[4.5rem] items-center gap-3 rounded-xl px-3 transition-colors ${on ? "lg:bg-paper-deep" : ""}`}>
              <button type="button" onClick={() => pick(b.id)} aria-label={`แก้ไข ${b.name}`} aria-current={on ? "true" : undefined} className="flex min-h-[4.5rem] min-w-0 flex-1 items-center gap-3 text-left">
                <span className="num grid h-11 w-11 shrink-0 place-items-center rounded-xl text-lg font-bold text-white" style={{ background: c }} aria-hidden="true">{b.prefix || letterOf(b.name)}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate font-semibold ${b.active ? "" : "text-ink-faint line-through"}`}>{b.name}</span>
                  <span className="num block truncate text-sm text-ink-soft">{b.prefix ? `คิว ${b.prefix}1, ${b.prefix}2… · ` : ""}{b.menuCount} เมนู · {b.active ? "เปิดขาย" : "ปิดอยู่"}</span>
                </span>
              </button>
              <BoothSwitch booth={b} />
            </li>
          );
        })}
      </ul>
      {cur && (
        <aside className="card hidden p-5 lg:block" aria-label="แก้ไขบูธ">
          <h2 className="mb-4 text-lg font-bold">แก้ไขบูธ</h2>
          <BoothForm key={cur.id} booth={cur} />
          <p className="mt-4 rounded-xl bg-paper-deep p-3 text-sm text-ink-soft">เปลี่ยนชื่อหรือตัวอักษรคิวได้ตลอด เลขคิวที่ออกไปแล้ว<span className="whitespace-nowrap">ไม่เปลี่ยน</span></p>
          <div className="mt-3"><DeleteBooth id={cur.id} name={cur.name} /></div>
        </aside>
      )}
      {cur && (
        <Sheet open={sheet} onClose={() => setSheet(false)} title={cur.name}>
          <div className="space-y-4">
            <BoothForm key={cur.id} booth={cur} onDone={() => setSheet(false)} />
            <div className="border-t border-line pt-3"><DeleteBooth id={cur.id} name={cur.name} /></div>
          </div>
        </Sheet>
      )}
    </div>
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
      <span aria-hidden="true" className={`relative h-8 w-14 rounded-full border transition-colors ${on ? "border-brand bg-brand" : "border-line-strong bg-paper-deep"}`}>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-slip ring-1 ring-black/10 transition-[left] motion-reduce:transition-none ${on ? "left-[1.625rem]" : "left-0.5"}`} />
      </span>
    </button>
  );
}
