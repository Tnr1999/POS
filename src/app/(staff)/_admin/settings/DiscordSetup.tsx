"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { setupDiscordAction } from "../actions";

/** Owner only (the page itself is). One press makes the Discord rooms and roles that are missing; pressing again adds nothing. */
export function DiscordSetup({ missing }: { missing: string[] }) {
  return (
    <section className="card p-4 md:p-5" aria-labelledby="s-dc">
      <h2 id="s-dc" className="text-lg font-bold">Discord</h2>
      <p className="mt-2 text-sm text-ink-soft">สร้างห้อง 🚨 เตือนด่วน · 📊 สรุปยอด (สำหรับเจ้าของ) · 🍻 ขายบูธ · 🍽️ ขายร้าน · 🧾 สลิป (ยอดขาย) · 🍳 ครัว · 🍸 บาร์ (หลังร้าน) พร้อม Role เจ้าของ ผู้จัดการ พนักงานขาย ครัว บาร์ ให้ครั้งเดียว กดซ้ำไม่สร้างซ้ำ ไม่ลบหรือแก้ของที่มีอยู่</p>
      {missing.length > 0 ? (
        <p className="mt-3 rounded-lg bg-paper-deep px-4 py-2.5 text-sm text-ink-soft" role="status">ยังตั้งค่าไม่ครบบน Vercel: <span className="num">{missing.join(", ")}</span></p>
      ) : (
        <ActionForm action={setupDiscordAction}>
          <div className="mt-3"><SubmitButton pendingText="กำลังตั้งห้อง…">ตั้งห้อง Discord</SubmitButton></div>
        </ActionForm>
      )}
    </section>
  );
}
