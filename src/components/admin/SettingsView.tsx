import { AddStaffForm, StaffRow } from "@/app/(staff)/_admin/settings/StaffForms";
import { SettingsForm } from "@/app/(staff)/_admin/settings/SettingsForm";
import { PageHeader } from "@/components/PageHeader";
import { PageContainer } from "@/components/ui";
import { requireRole } from "@/server/session";
import { getShop } from "@/server/shop";
import { listStaff } from "@/server/staff";

/** Shop details and staff PINs. One page, shown as a "ตั้งค่า" tab inside whichever side you are managing. */
export async function SettingsView() {
  await requireRole("OWNER");
  const [shop, people] = await Promise.all([getShop(), listStaff()]);
  const on = people.some((p) => p.active);
  return (
    <PageContainer width="wide"><div className="max-w-5xl">
      <PageHeader
        title="ตั้งค่า"
        hint="ใช้ร่วมกันทั้งร้านอาหารและออกบูธ: ชื่อที่ขึ้นบนใบเสร็จ ค่าบริการ พร้อมเพย์ และพนักงานที่เข้าระบบด้วย user + PIN"
      />
      <section aria-label="ร้าน">
        <SettingsForm
          shop={{ name: shop.name, service: shop.serviceBp / 100, promptPayId: shop.promptPayId ?? "", footer: shop.receiptFooter ?? "" }}
        />
      </section>

      <section className="mt-6 lg:max-w-[calc(100%-22rem)]" aria-labelledby="s-staff">
        <h2 id="s-staff" className="text-lg font-semibold">พนักงานและ PIN</h2>
        <p className="mb-4 mt-1 max-w-2xl text-ink-soft">แต่ละคนมี user และ PIN 6 หลักของตัวเอง ใช้สองอย่างนี้เข้าระบบ และกำหนดได้ว่าเข้าได้เฉพาะออกบูธ เฉพาะร้านอาหาร หรือทั้งสองฝั่ง ระบบจะรู้ว่าใครขายหรือยกเลิกบิล ถ้ายังไม่มีใครในรายชื่อ ทุกคนใช้รหัสผ่านร้านเหมือนเดิม</p>
        <p className={`mb-5 rounded-lg px-4 py-2.5 text-sm font-medium ${on ? "bg-ok-wash text-ok" : "bg-paper-deep text-ink-soft"}`} role="status">
          {on ? "เปิดใช้อยู่ — พนักงานเข้าด้วย user + PIN ของตัวเอง รหัสผ่านพนักงานกลางของร้านเลิกใช้ได้ (รหัสผ่านเจ้าของยังใช้ได้เสมอ) ปิดทุกคนเพื่อกลับไปแบบเดิม" : "ยังไม่ได้เปิดใช้ — เพิ่มพนักงานคนแรกเพื่อเริ่มใช้"}
        </p>
        <div className="card p-5"><AddStaffForm /></div>
        <h3 className="mb-3 mt-8 text-base font-semibold">รายชื่อ</h3>
        <ul className="card divide-y divide-line overflow-hidden">
          {people.length === 0 && <li className="px-4 py-6 text-center text-ink-faint">ยังไม่มีพนักงาน</li>}
          {people.map((p) => <StaffRow key={p.id} p={p} />)}
        </ul>
        <p className="mt-4 text-sm text-ink-faint">แต่ละคนมี user (ไม่ซ้ำกัน) คู่กับ PIN 6 หลักสำหรับล็อกอิน ลืม user หรือ PIN: ดู/ตั้งใหม่ให้ที่นี่ PIN เก็บแบบเข้ารหัสทางเดียว ดูย้อนหลังไม่ได้</p>
      </section>

      <section className="mt-6 rounded-lg bg-paper-deep p-5 text-sm text-ink-soft lg:max-w-[calc(100%-22rem)]">
        <h2 className="text-base font-semibold text-ink">รหัสผ่านและความปลอดภัย</h2>
        <p className="mt-2">
          รหัสผ่านเจ้าของ/พนักงานและคีย์เซ็นการล็อกอิน ตั้งในตัวแปรสภาพแวดล้อม <code>OWNER_PASSWORD</code>, <code>STAFF_PASSWORD</code>, <code>AUTH_SECRET</code> ของโฮสต์
          (เช่น Vercel → Settings → Environment Variables) เปลี่ยนแล้วต้อง redeploy
        </p>
        <p className="mt-2">บิลที่ปิดไปแล้วจะไม่เปลี่ยนตามค่าบริการที่แก้ที่นี่ — ใบเสร็จเก่าคงยอดเดิมเสมอ</p>
      </section>
    </div></PageContainer>
  );
}
