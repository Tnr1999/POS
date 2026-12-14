"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { saveSettingsAction } from "../actions";

type S = { name: string; vat: number; service: number; vatIncluded: boolean; promptPayId: string; footer: string };

export function SettingsForm({ shop }: { shop: S }) {
  return (
    <ActionForm action={saveSettingsAction} className="mt-6 space-y-5">
      <div>
        <label className="label" htmlFor="s-name">ชื่อร้าน (แสดงบนหน้าสั่งอาหารและใบเสร็จ)</label>
        <input id="s-name" name="name" className="field display" defaultValue={shop.name} maxLength={60} required />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="s-service">ค่าบริการ (%)</label>
          <input id="s-service" name="service" className="field num" inputMode="decimal" defaultValue={shop.service || ""} placeholder="0" />
        </div>
        <div>
          <label className="label" htmlFor="s-vat">VAT (%)</label>
          <input id="s-vat" name="vat" className="field num" inputMode="decimal" defaultValue={shop.vat || ""} placeholder="0 ถ้าไม่ได้จด VAT" />
        </div>
      </div>

      <fieldset>
        <legend className="label">ราคาในเมนู</legend>
        <label className="flex min-h-11 items-center gap-3"><input type="radio" name="vatMode" value="included" defaultChecked={shop.vatIncluded} className="h-5 w-5 accent-[var(--color-ink)]" /> รวม VAT แล้ว (ลูกค้าจ่ายเท่าราคาเมนู)</label>
        <label className="flex min-h-11 items-center gap-3"><input type="radio" name="vatMode" value="added" defaultChecked={!shop.vatIncluded} className="h-5 w-5 accent-[var(--color-ink)]" /> ยังไม่รวม VAT (บวกเพิ่มตอนคิดเงิน)</label>
      </fieldset>

      <div>
        <label className="label" htmlFor="s-pp">พร้อมเพย์ (เบอร์มือถือ หรือเลขบัตรประชาชน/ภาษี)</label>
        <input id="s-pp" name="promptPayId" className="field num" inputMode="numeric" defaultValue={shop.promptPayId} placeholder="0812345678" />
        <p className="mt-1 text-sm text-ink-faint">ใส่แล้ว ตอนคิดเงินจะมี QR พร้อมยอดให้ลูกค้าสแกนจ่ายได้เลย</p>
      </div>

      <div>
        <label className="label" htmlFor="s-footer">ข้อความท้ายใบเสร็จ</label>
        <input id="s-footer" name="footer" className="field" defaultValue={shop.footer} maxLength={120} />
      </div>

      <SubmitButton className="btn btn-ink btn-lg">บันทึกการตั้งค่า</SubmitButton>
    </ActionForm>
  );
}
