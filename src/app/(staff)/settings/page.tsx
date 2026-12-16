import type { Metadata } from "next";
import { SettingsForm } from "@/app/(staff)/_admin/settings/SettingsForm";
import { PageHeader } from "@/components/PageHeader";
import { IconSliders } from "@/components/icons";
import { requireRole } from "@/server/session";
import { getShop } from "@/server/shop";

export const metadata: Metadata = { title: "ตั้งค่า" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireRole("OWNER");
  const shop = await getShop();
  return (
    <main className="mx-auto max-w-xl px-4 py-6 md:px-6">
      <PageHeader
        title="ตั้งค่า"
        icon={<IconSliders />}
        back={{ href: "/", label: "หน้าหลัก" }}
        hint="ใช้ร่วมกันทั้งร้านอาหารและออกบูธ: ชื่อที่ขึ้นบนใบเสร็จ ภาษี ค่าบริการ และพร้อมเพย์"
      />
      <div className="card p-5">
        <SettingsForm
          shop={{
            name: shop.name, vat: shop.vatBp / 100, service: shop.serviceBp / 100,
            vatIncluded: shop.vatIncluded, promptPayId: shop.promptPayId ?? "", footer: shop.receiptFooter ?? "",
          }}
        />
      </div>
      <section className="mt-8 rounded-2xl bg-paper-deep p-5 text-sm text-ink-soft">
        <h2 className="text-base font-semibold text-ink">รหัสผ่านและความปลอดภัย</h2>
        <p className="mt-2">
          รหัสผ่านเจ้าของ/พนักงานและคีย์เซ็นการล็อกอิน ตั้งในตัวแปรสภาพแวดล้อม <code>OWNER_PASSWORD</code>, <code>STAFF_PASSWORD</code>, <code>AUTH_SECRET</code> ของโฮสต์
          (เช่น Vercel → Settings → Environment Variables) เปลี่ยนแล้วต้อง redeploy
        </p>
        <p className="mt-2">บิลที่ปิดไปแล้วจะไม่เปลี่ยนตาม VAT หรือค่าบริการที่แก้ที่นี่ — ใบเสร็จเก่าคงยอดเดิมเสมอ</p>
      </section>
    </main>
  );
}
