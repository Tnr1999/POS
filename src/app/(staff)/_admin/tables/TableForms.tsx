"use client";

import { ActionForm, ConfirmButton, SubmitButton } from "@/components/forms";
import { Badge } from "@/components/ui";
import { CopyButton } from "@/components/CopyButton";
import { createTableAction, deleteTableAction, renameTableAction, rotateTableAction } from "../actions";

export function AddTable() {
  return (
    <ActionForm action={createTableAction} className="flex items-end gap-2" resetOnSuccess>
      <div className="flex-1">
        <label className="label" htmlFor="new-table">เพิ่มโต๊ะ</label>
        <input id="new-table" name="name" className="field" placeholder="เช่น โต๊ะ 7 หรือ ริมหน้าต่าง" maxLength={30} required />
      </div>
      <SubmitButton className="btn btn-brand" pendingText="…">เพิ่ม</SubmitButton>
    </ActionForm>
  );
}

export function TableRow({ table, link }: { table: { id: string; name: string; openOrderId: string | null }; link: string }) {
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <ActionForm action={renameTableAction} className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={table.id} />
          <label className="sr-only" htmlFor={`t-${table.id}`}>ชื่อโต๊ะ</label>
          <input id={`t-${table.id}`} name="name" className="field display min-w-[8rem] flex-1 sm:max-w-48" defaultValue={table.name} maxLength={30} required />
          <SubmitButton className="btn btn-quiet btn-sm" pendingText="…">เปลี่ยนชื่อ</SubmitButton>
        </ActionForm>
        {table.openOrderId && <Badge tone="warn">มีบิลค้าง</Badge>}
        <CopyButton text={link} />
        <ConfirmButton
          label="ออก QR ใหม่"
          title={`ออก QR ใหม่ให้ ${table.name}?`}
          message="QR ที่แปะอยู่เดิมจะใช้ไม่ได้ทันที ต้องพิมพ์ใบใหม่ไปเปลี่ยน ใช้เมื่อสงสัยว่ามีคนเอา QR ไปสั่งจากที่อื่น"
          confirmLabel="ออก QR ใหม่"
          onConfirm={() => rotateTableAction(table.id)}
        />
        <ConfirmButton
          className="btn btn-quiet btn-sm"
          label="ลบ"
          title={`ลบ ${table.name}?`}
          message="บิลเก่าของโต๊ะนี้ยังอยู่ในรายงาน ลบไม่ได้ถ้ามีบิลที่ยังไม่ปิด"
          confirmLabel="ลบโต๊ะ"
          onConfirm={() => deleteTableAction(table.id)}
        />
      </div>
      <p className="mt-1 truncate text-xs text-ink-faint">{link}</p>
    </li>
  );
}
