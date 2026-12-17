"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { saveSettingsAction } from "../actions";

type S = { name: string; service: number; promptPayId: string; footer: string };

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line py-5 first:border-t-0 first:pt-0">
      <h3 className="mb-3 text-xs font-bold tracking-wide text-ink-faint">{title}</h3>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

/** Shop details in groups; the save button appears (sticky) only once something has been edited. */
export function SettingsForm({ shop }: { shop: S }) {
  const [dirty, setDirty] = useState(false);
  const check = (f: HTMLFormElement) => {
    const v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement).value;
    setDirty(v("name") !== shop.name || v("service") !== String(shop.service || "") || v("promptPayId") !== shop.promptPayId || v("footer") !== shop.footer);
  };
  return (
    <ActionForm action={saveSettingsAction} onSuccess={() => setDirty(false)}>
      <div onInput={(e) => { const f = (e.target as HTMLInputElement).form; if (f) check(f); }}>
        <Group title="ร้าน">
          <div>
            <label className="label" htmlFor="s-name">ชื่อร้าน (แสดงบนหน้าสั่งอาหารและใบเสร็จ)</label>
            <input id="s-name" name="name" className="field display" defaultValue={shop.name} maxLength={60} required />
          </div>
        </Group>
        <Group title="การคิดเงิน">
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
        </Group>
        <Group title="ใบเสร็จ">
          <div>
            <label className="label" htmlFor="s-footer">ข้อความท้ายใบเสร็จ</label>
            <input id="s-footer" name="footer" className="field" defaultValue={shop.footer} maxLength={120} />
          </div>
        </Group>
      </div>
      {dirty && (
        <div className="sticky bottom-20 z-10 -mx-5 mt-2 border-t border-line bg-slip px-5 py-3 lg:bottom-0 short:bottom-0">
          <SubmitButton className="btn btn-brand btn-lg w-full sm:w-auto">บันทึกการตั้งค่า</SubmitButton>
        </div>
      )}
    </ActionForm>
  );
}
