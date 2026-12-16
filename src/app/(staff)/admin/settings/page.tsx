import type { Metadata } from "next";
import { requireRole } from "@/server/session";
import { getShop } from "@/server/shop";
import { SettingsForm } from "./SettingsForm";

export const metadata: Metadata = { title: "ตั้งค่าร้าน" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireRole("OWNER");
  const shop = await getShop();
  return (
    <main className="mx-auto max-w-xl px-4 py-6 md:px-6">
      <h1 className="text-2xl md:text-3xl">ตั้งค่าร้าน</h1>
      <SettingsForm
        shop={{
          name: shop.name, vat: shop.vatBp / 100, service: shop.serviceBp / 100,
          vatIncluded: shop.vatIncluded, promptPayId: shop.promptPayId ?? "", footer: shop.receiptFooter ?? "",
        }}
      />
      <section className="mt-10 border-t border-line pt-6 text-sm text-ink-soft">
        <h2 className="text-lg text-ink">รหัสผ่านและความปลอดภัย</h2>
        <p className="mt-2">
          รหัสผ่านเจ้าของ/พนักงานและคีย์เซ็นการล็อกอิน ตั้งในตัวแปรสภาพแวดล้อม <code>OWNER_PASSWORD</code>, <code>STAFF_PASSWORD</code>, <code>AUTH_SECRET</code> ของโฮสต์
          (เช่น Vercel → Settings → Environment Variables) เปลี่ยนแล้วต้อง redeploy
        </p>
        <p className="mt-2">บิลที่ปิดไปแล้วจะไม่เปลี่ยนตาม VAT หรือค่าบริการที่แก้ที่นี่ — ใบเสร็จเก่าคงยอดเดิมเสมอ</p>
      </section>
    </main>
  );
}
