"use client";

import { useState } from "react";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/forms";
import { IconEdit, IconPlus, IconTable } from "@/components/icons";
import { Sheet } from "@/components/Sheet";
import { createTableAction, deleteTableAction, renameTableAction } from "../actions";

/** "+ เพิ่มโต๊ะ" in the page header: the name field lives in a sheet, not on the page. */
export function AddTable() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-brand" onClick={() => setOpen(true)}><IconPlus width={20} height={20} aria-hidden="true" /> เพิ่มโต๊ะ</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="เพิ่มโต๊ะ">
        <ActionForm action={createTableAction} className="grid gap-4" resetOnSuccess onSuccess={() => setOpen(false)}>
          <div>
            <label className="label" htmlFor="new-table">ชื่อโต๊ะ</label>
            <input id="new-table" name="name" className="field" placeholder="เช่น โต๊ะ 7 หรือ ริมหน้าต่าง" maxLength={30} required autoFocus />
          </div>
          <SubmitButton className="btn btn-brand w-full" pendingText="…">เพิ่มโต๊ะ</SubmitButton>
        </ActionForm>
      </Sheet>
    </>
  );
}

type BoardTable = { id: string; name: string; openOrderId: string | null; opened: boolean };

/** The table list (icon, name, state) with the selected table's QR, name and actions beside it; a sheet below 1024. */
export function TablesBoard({ tables }: { tables: BoardTable[] }) {
  const [sel, setSel] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const cur = tables.find((t) => t.id === sel) ?? tables[0];
  const detail = (idp: string) => (
    <div className="grid gap-3" key={`${idp}-${cur.id}`}>
      <div className="min-w-0">
        <h2 className="display truncate text-xl font-bold">{cur.name}</h2>
        <p className="mt-1 text-sm text-ink-soft">QR ของโต๊ะนี้ออกใหม่ทุกครั้งที่เปิดโต๊ะ จากหน้าผังโต๊ะ และพิมพ์ที่เคาน์เตอร์ ที่นี่แก้ได้แค่ชื่อกับลบโต๊ะ</p>
      </div>
      <ActionForm action={renameTableAction} className="grid gap-2" onSuccess={() => setSheet(false)}>
        <input type="hidden" name="id" value={cur.id} />
        <label className="label" htmlFor={`${idp}-rn`}>ชื่อโต๊ะ</label>
        <input id={`${idp}-rn`} name="name" className="field" defaultValue={cur.name} maxLength={30} required />
        <SubmitButton className="btn btn-brand w-fit" pendingText="…">บันทึกชื่อ</SubmitButton>
      </ActionForm>
      <div className="flex flex-wrap gap-2">
        <ConfirmButton
          className="btn !border-chili !text-chili"
          label="ลบโต๊ะ"
          title={`ลบ ${cur.name}?`}
          message="บิลเก่าของโต๊ะนี้ยังอยู่ในรายงาน ลบไม่ได้ถ้ามีบิลที่ยังไม่ปิด หรือโต๊ะยังเปิดอยู่"
          confirmLabel="ลบโต๊ะ"
          onConfirm={() => deleteTableAction(cur.id)}
        />
      </div>
    </div>
  );
  return (
    <>
      <div className="grid min-w-0 items-start gap-3 md:gap-4 lg:grid-cols-[minmax(0,1fr)_25rem]">
        <ul className="card divide-y divide-line px-4 py-1 md:px-5">
          {tables.map((t) => {
            const on = t.id === cur.id;
            return (
              <li key={t.id}>
                <button type="button" aria-current={on ? "true" : undefined} onClick={() => { setSel(t.id); setSheet(!window.matchMedia("(min-width: 1024px)").matches); }}
                  className="flex min-h-16 w-full items-center gap-3 py-2 text-left">
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${on ? "bg-brand text-onbrand" : "bg-paper-deep text-ink-soft"}`} aria-hidden="true"><IconTable width={20} height={20} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{t.name}</span>
                    <span className="block text-sm text-ink-soft">{t.openOrderId ? "มีลูกค้าอยู่" : t.opened ? "เปิดแล้ว ยังไม่สั่ง" : "ว่าง"}</span>
                  </span>
                  <IconEdit width={20} height={20} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
        <aside className="card hidden p-5 lg:block" aria-label={cur.name}>{detail("d")}</aside>
      </div>
      <div className="lg:hidden">
        <Sheet open={sheet} onClose={() => setSheet(false)} title={cur.name}>{sheet && detail("m")}</Sheet>
      </div>
    </>
  );
}
