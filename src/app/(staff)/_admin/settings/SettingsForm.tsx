"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { baht } from "@/lib/money";
import { saveSettingsAction } from "../actions";

type S = { name: string; service: number; promptPayId: string; footer: string };

function Group({ title, aside, children }: { title: string; aside?: string; children: React.ReactNode }) {
  return (
    <section className="card p-5">
      <div className="mb-3 flex items-baseline justify-between gap-3"><h3 className="text-base font-semibold">{title}</h3>{aside && <span className="text-sm text-ink-faint">{aside}</span>}</div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

/** Shop details in groups; the save button appears (sticky) only once something has been edited. */
export function SettingsForm({ shop }: { shop: S }) {
  const [dirty, setDirty] = useState(false);
  const [live, setLive] = useState({ name: shop.name, service: String(shop.service || ""), footer: shop.footer });
  const check = (f: HTMLFormElement) => {
    const v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement).value;
    setLive({ name: v("name"), service: v("service"), footer: v("footer") });
    setDirty(v("name") !== shop.name || v("service") !== String(shop.service || "") || v("promptPayId") !== shop.promptPayId || v("footer") !== shop.footer);
  };
  return (
    <ActionForm action={saveSettingsAction} onSuccess={() => setDirty(false)}>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]" onInput={(e) => { const f = (e.target as HTMLInputElement).form; if (f) check(f); }}>
        <div className="space-y-4">
        <Group title="ข้อมูลร้าน">
          <div>
            <label className="label" htmlFor="s-name">ชื่อร้าน (แสดงบนหน้าสั่งอาหารและใบเสร็จ)</label>
            <input id="s-name" name="name" className="field display" defaultValue={shop.name} maxLength={60} required />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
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
          </div>
        </Group>
        <Group title="ใบเสร็จ">
          <div>
            <label className="label" htmlFor="s-footer">ข้อความท้ายใบเสร็จ</label>
            <input id="s-footer" name="footer" className="field" defaultValue={shop.footer} maxLength={120} />
          </div>
        </Group>
        </div>
        <aside className="card p-4 lg:sticky lg:top-4"><ReceiptPreview name={live.name} service={live.service} footer={live.footer} /></aside>
      </div>
      {dirty && (
        <div className="sticky bottom-20 z-10 -mx-5 mt-2 border-t border-line bg-slip px-5 py-3 lg:bottom-0 short:bottom-0">
          <SubmitButton className="btn btn-brand btn-lg w-full sm:w-auto">บันทึกการตั้งค่า</SubmitButton>
        </div>
      )}
    </ActionForm>
  );
}

/** A small mock slip that follows what is typed above, so the owner sees the receipt change before saving. */
function ReceiptPreview({ name, service, footer }: { name: string; service: string; footer: string }) {
  const sub = 104000;
  const pct = Math.max(0, Math.min(30, parseFloat(service) || 0));
  const svc = Math.round((sub * pct) / 100);
  const rows: [string, number][] = [["หมูทอดน้ำปลา", 18000], ["ต้มแซ่บกระดูกอ่อน", 22000], ["เบียร์ขวดใหญ่ ×4", 56000], ["ข้าวสวย ×2", 8000]];
  return (
    <div aria-label="ตัวอย่างใบเสร็จ">
      <p className="label">หน้าตาใบเสร็จ</p>
      <div className="mx-auto max-w-[17rem] rounded-xl border border-line bg-white p-4 text-sm shadow-[0_1px_3px_rgb(47_39_32/.14)]">
        <p className="text-center text-base font-semibold">{name || "ชื่อร้าน"}</p>
        <p className="text-center text-xs text-ink-faint">โต๊ะ 5 · บิล A042</p>
        <ul className="num mt-3 space-y-1">
          {rows.map(([n, v]) => <li key={n} className="flex justify-between gap-2"><span>{n}</span><span>{baht(v)}</span></li>)}
        </ul>
        <div className="num mt-3 space-y-1 border-t border-dashed border-line-strong pt-2">
          <p className="flex justify-between"><span>รวม</span><span>{baht(sub)}</span></p>
          {pct > 0 && <p className="flex justify-between"><span>ค่าบริการ {pct}%</span><span>{baht(svc)}</span></p>}
          <p className="flex justify-between font-bold"><span>ยอดสุทธิ</span><span>฿{baht(sub + svc)}</span></p>
        </div>
        {footer && <p className="mt-3 text-center text-xs text-ink-soft">{footer}</p>}
      </div>
    </div>
  );
}
