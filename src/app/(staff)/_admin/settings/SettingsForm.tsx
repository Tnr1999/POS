"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { saveSettingsAction } from "../actions";

type S = { name: string; service: number; promptPayId: string; footer: string };

export function SettingsForm({ shop }: { shop: S }) {
  return (
    <ActionForm action={saveSettingsAction} className="space-y-5">
      <div>
        <label className="label" htmlFor="s-name">ชื่อร้าน (แสดงบนหน้าสั่งอาหารและใบเสร็จ)</label>
        <input id="s-name" name="name" className="field display" defaultValue={shop.name} maxLength={60} required />
      </div>

      <div>
        <label className="label" htmlFor="s-service">ค่าบริการ (%)</label>
        <input id="s-service" name="service" className="field num max-w-40" inputMode="decimal" defaultValue={shop.service || ""} placeholder="0" />
        <p className="mt-1 text-sm text-ink-faint">บวกเพิ่มจากยอดรวมตอนคิดเงิน ใส่ 0 หรือเว้นว่างถ้าไม่เก็บ</p>
      </div>

      <div>
        <label className="label" htmlFor="s-pp">พร้อมเพย์ (เบอร์มือถือ หรือเลขบัตรประชาชน/ภาษี)</label>
        <input id="s-pp" name="promptPayId" className="field num" inputMode="numeric" defaultValue={shop.promptPayId} placeholder="0812345678" />
        <p className="mt-1 text-sm text-ink-faint">ใส่แล้ว ตอนคิดเงินจะมี QR พร้อมยอดให้ลูกค้าสแกนจ่ายได้เลย</p>
      </div>

      <div>
        <label className="label" htmlFor="s-footer">ข้อความท้ายใบเสร็จ</label>
        <input id="s-footer" name="footer" className="field" defaultValue={shop.footer} maxLength={120} />
      </div>

      <SubmitButton className="btn btn-brand btn-lg">บันทึกการตั้งค่า</SubmitButton>
    </ActionForm>
  );
}
