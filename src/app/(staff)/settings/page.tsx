import type { Metadata } from "next";
import Link from "next/link";
import { SettingsForm } from "@/app/(staff)/_admin/settings/SettingsForm";
import { PageHeader } from "@/components/PageHeader";
import { IconSliders } from "@/components/icons";
import { requireRole } from "@/server/session";
import { getShop } from "@/server/shop";
import { PageContainer } from "@/components/ui";

export const metadata: Metadata = { title: "ตั้งค่า" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireRole("OWNER");
  const shop = await getShop();
  return (
    <PageContainer width="sm">
      <PageHeader
        title="ตั้งค่า"
        icon={<IconSliders />}
        back={{ href: "/", label: "หน้าหลัก" }}
        hint="ใช้ร่วมกันทั้งร้านอาหารและออกบูธ: ชื่อที่ขึ้นบนใบเสร็จ ค่าบริการ และพร้อมเพย์"
      />
      <div className="card p-5">
        <SettingsForm
          shop={{
            name: shop.name, service: shop.serviceBp / 100,
            promptPayId: shop.promptPayId ?? "", footer: shop.receiptFooter ?? "",
          }}
        />
      </div>
      <Link href="/settings/staff" className="card group mt-4 flex items-center gap-3 p-5 transition-colors duration-150 hover:border-brand">
        <span className="min-w-0 flex-1">
          <span className="display block text-lg font-semibold">พนักงานและ PIN</span>
          <span className="block text-sm text-ink-faint">ให้แต่ละคนมี PIN เพื่อดูว่าใครขาย ใครยกเลิกบิล</span>
        </span>
        <span aria-hidden="true" className="text-ink-faint group-hover:text-brand">›</span>
      </Link>
      <section className="mt-8 rounded-2xl bg-paper-deep p-5 text-sm text-ink-soft">
        <h2 className="text-base font-semibold text-ink">รหัสผ่านและความปลอดภัย</h2>
        <p className="mt-2">
          รหัสผ่านเจ้าของ/พนักงานและคีย์เซ็นการล็อกอิน ตั้งในตัวแปรสภาพแวดล้อม <code>OWNER_PASSWORD</code>, <code>STAFF_PASSWORD</code>, <code>AUTH_SECRET</code> ของโฮสต์
          (เช่น Vercel → Settings → Environment Variables) เปลี่ยนแล้วต้อง redeploy
        </p>
        <p className="mt-2">บิลที่ปิดไปแล้วจะไม่เปลี่ยนตามค่าบริการที่แก้ที่นี่ — ใบเสร็จเก่าคงยอดเดิมเสมอ</p>
      </section>
    </PageContainer>
  );
}
