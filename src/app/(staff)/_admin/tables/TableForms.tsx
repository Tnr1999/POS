"use client";

import { useState } from "react";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/forms";
import { IconEdit, IconMore, IconPlus, IconQr, IconTable } from "@/components/icons";
import { Sheet } from "@/components/Sheet";
import { Badge } from "@/components/ui";
import { CopyButton } from "@/components/CopyButton";
import { createTableAction, deleteTableAction, renameTableAction, rotateTableAction } from "../actions";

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

/** One table: name + state, a QR button and a "⋯" menu (rename, copy link, new QR, delete), each in a sheet. */
export function TableRow({ table, link, qr }: { table: { id: string; name: string; openOrderId: string | null }; link: string; qr: string }) {
  const [sheet, setSheet] = useState<null | "qr" | "more">(null);
  return (
    <li className="flex min-h-16 items-center gap-2 px-4 py-2">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-semibold">{table.name}</span>
        {table.openOrderId ? <Badge tone="warn" className="mt-0.5 max-w-full !whitespace-normal !py-0.5 !leading-tight">มีบิลค้าง</Badge> : <span className="text-sm text-ink-soft">ว่าง</span>}
      </span>
      <button type="button" className="btn btn-quiet !min-h-11 !w-11 !p-0" onClick={() => setSheet("qr")} aria-label={`QR ${table.name}`}><IconQr width={22} height={22} /></button>
      <button type="button" className="btn btn-quiet !min-h-11 !w-11 !p-0" onClick={() => setSheet("more")} aria-label={`จัดการ ${table.name}`}><IconMore width={22} height={22} /></button>

      <Sheet open={sheet === "qr"} onClose={() => setSheet(null)} title={`QR ${table.name}`}>
        <div className="grid justify-items-center gap-3 py-2">
          <div className="h-52 w-52 rounded-md bg-white p-3 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} role="img" aria-label={`QR ${table.name}`} />
          <p className="max-w-full break-all text-center text-sm text-ink-soft">{link}</p>
          <CopyButton text={link} />
        </div>
      </Sheet>

      <Sheet open={sheet === "more"} onClose={() => setSheet(null)} title={table.name}>
        <div className="grid gap-4">
          <ActionForm action={renameTableAction} className="grid gap-3" onSuccess={() => setSheet(null)}>
            <input type="hidden" name="id" value={table.id} />
            <div>
              <label className="label" htmlFor={`t-${table.id}`}>ชื่อโต๊ะ</label>
              <input id={`t-${table.id}`} name="name" className="field" defaultValue={table.name} maxLength={30} required />
            </div>
            <SubmitButton className="btn btn-brand w-full" pendingText="…">บันทึกชื่อ</SubmitButton>
          </ActionForm>
          <div className="grid gap-2 border-t border-line pt-4">
            <CopyButton text={link} />
            <ConfirmButton
              label="ออก QR ใหม่"
              title={`ออก QR ใหม่ให้ ${table.name}?`}
              message="QR ที่แปะอยู่เดิมจะใช้ไม่ได้ทันที ต้องพิมพ์ใบใหม่ไปเปลี่ยน ใช้เมื่อสงสัยว่ามีคนเอา QR ไปสั่งจากที่อื่น"
              confirmLabel="ออก QR ใหม่"
              onConfirm={() => rotateTableAction(table.id)}
            />
            <ConfirmButton
              className="btn btn-quiet !text-chili"
              label="ลบโต๊ะ"
              title={`ลบ ${table.name}?`}
              message="บิลเก่าของโต๊ะนี้ยังอยู่ในรายงาน ลบไม่ได้ถ้ามีบิลที่ยังไม่ปิด"
              confirmLabel="ลบโต๊ะ"
              onConfirm={() => deleteTableAction(table.id)}
            />
          </div>
        </div>
      </Sheet>
    </li>
  );
}

type BoardTable = { id: string; name: string; openOrderId: string | null; svg: string; link: string };

/** The table list (icon, name, state) with the selected table's QR, name and actions beside it; a sheet below 1024. */
export function TablesBoard({ tables }: { tables: BoardTable[] }) {
  const [sel, setSel] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const cur = tables.find((t) => t.id === sel) ?? tables[0];
  const detail = (idp: string) => (
    <div className="grid gap-3" key={`${idp}-${cur.id}`}>
      <div className="flex items-center gap-4">
        <div className="h-28 w-28 shrink-0 rounded-xl bg-white p-2 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: cur.svg }} role="img" aria-label={`QR ${cur.name}`} />
        <div className="min-w-0">
          <h2 className="display truncate text-xl font-bold">{cur.name}</h2>
          <p className="mt-1 text-sm text-ink-soft">ลูกค้าสแกนเพื่อดูเมนูและสั่ง ออเดอร์เข้าบิลโต๊ะนี้เอง</p>
        </div>
      </div>
      <div className="flex items-center gap-2 rounded-xl bg-paper-deep py-1.5 pl-3 pr-1.5 text-[0.8125rem] text-ink-soft">
        <span className="min-w-0 flex-1 truncate">{cur.link.replace(/^https?:\/\/[^/]+/, "")}</span>
        <CopyButton text={cur.link} />
      </div>
      <ActionForm action={renameTableAction} className="grid gap-2" onSuccess={() => setSheet(false)}>
        <input type="hidden" name="id" value={cur.id} />
        <label className="label" htmlFor={`${idp}-rn`}>ชื่อโต๊ะ</label>
        <input id={`${idp}-rn`} name="name" className="field" defaultValue={cur.name} maxLength={30} required />
        <SubmitButton className="btn btn-brand w-fit" pendingText="…">บันทึกชื่อ</SubmitButton>
      </ActionForm>
      <p className="rounded-xl bg-sun-wash p-3 text-sm text-ink-soft">ออก QR ใหม่แล้ว ใบเก่าที่แปะอยู่จะใช้ไม่ได้ทันที ใช้เมื่อสงสัยว่ามีคนเอา QR ไปสั่งจากที่อื่น</p>
      <div className="flex flex-wrap gap-2">
        <ConfirmButton
          label="ออก QR ใหม่"
          title={`ออก QR ใหม่ให้ ${cur.name}?`}
          message="QR ที่แปะอยู่เดิมจะใช้ไม่ได้ทันที ต้องพิมพ์ใบใหม่ไปเปลี่ยน ใช้เมื่อสงสัยว่ามีคนเอา QR ไปสั่งจากที่อื่น"
          confirmLabel="ออก QR ใหม่"
          onConfirm={() => rotateTableAction(cur.id)}
        />
        <ConfirmButton
          className="btn !border-chili !text-chili"
          label="ลบโต๊ะ"
          title={`ลบ ${cur.name}?`}
          message="บิลเก่าของโต๊ะนี้ยังอยู่ในรายงาน ลบไม่ได้ถ้ามีบิลที่ยังไม่ปิด"
          confirmLabel="ลบโต๊ะ"
          onConfirm={() => deleteTableAction(cur.id)}
        />
      </div>
    </div>
  );
  return (
    <>
      <div className="grid min-w-0 items-start gap-3 md:gap-4 min-[1100px]:grid-cols-[minmax(0,1fr)_25rem]">
        <ul className="card divide-y divide-line px-4 py-1 md:px-5">
          {tables.map((t) => {
            const on = t.id === cur.id;
            return (
              <li key={t.id}>
                <button type="button" aria-current={on ? "true" : undefined} onClick={() => { setSel(t.id); setSheet(!window.matchMedia("(min-width: 1100px)").matches); }}
                  className="flex min-h-16 w-full items-center gap-3 py-2 text-left">
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${on ? "bg-brand text-onbrand" : "bg-paper-deep text-ink-soft"}`} aria-hidden="true"><IconTable width={20} height={20} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{t.name}</span>
                    <span className="block text-sm text-ink-soft">{t.openOrderId ? "มีลูกค้าอยู่" : "ว่าง"}</span>
                  </span>
                  <IconEdit width={20} height={20} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
        <aside className="card hidden p-5 min-[1100px]:block" aria-label={`QR ${cur.name}`}>{detail("d")}</aside>
      </div>
      <div className="min-[1100px]:hidden">
        <Sheet open={sheet} onClose={() => setSheet(false)} title={cur.name}>{sheet && detail("m")}</Sheet>
      </div>
    </>
  );
}
