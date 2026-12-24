import { AddStaffButton, StaffRow } from "@/app/(staff)/_admin/settings/StaffForms";
import { SettingsForm } from "@/app/(staff)/_admin/settings/SettingsForm";
import { DiscordSetup } from "@/app/(staff)/_admin/settings/DiscordSetup";
import { PageContainer } from "@/components/ui";
import { missingBotKeys } from "@/server/discordBot";
import { requireRole } from "@/server/session";
import { getShop } from "@/server/shop";
import { listStaff } from "@/server/staff";

/** Shop details and staff PINs. One page, shown as a "ตั้งค่า" tab inside whichever side you are managing. */
export async function SettingsView() {
  await requireRole("OWNER");
  const [shop, people] = await Promise.all([getShop(), listStaff()]);
  const on = people.some((p) => p.active);
  return (
    <PageContainer width="tool">
      <div className="grid items-start gap-3 md:gap-4 lg:grid-cols-[minmax(0,1fr)_25rem]">
        <section className="card order-1 min-w-0 p-4 md:p-5" aria-labelledby="s-staff">
          <div className="flex items-center gap-3">
            <h2 id="s-staff" className="mr-auto text-lg font-bold">พนักงานและ PIN</h2>
            <AddStaffButton />
          </div>
          <p className="mb-2 mt-3 max-w-2xl text-ink-soft">แต่ละคนเข้าด้วย user ของตัวเองกับ <span className="whitespace-nowrap">PIN 6 หลัก</span> <span className="whitespace-nowrap">1 บัญชี</span>ใช้ได้ทีละเครื่อง</p>
          <p className={`mb-3 rounded-lg px-4 py-2.5 text-sm font-medium ${on ? "bg-herb-wash text-ok" : "bg-paper-deep text-ink-soft"}`} role="status">
            {on ? "เปิดใช้อยู่ — พนักงานเข้าด้วย user + PIN ของตัวเอง รหัสผ่านพนักงานกลางใช้ไม่ได้แล้ว" : "ยังไม่มีใครเปิดใช้ — เพิ่มพนักงานคนแรกเพื่อเริ่มใช้ user + PIN"}
          </p>
          <ul className="divide-y divide-line">
            {people.length === 0 && <li className="px-4 py-6 text-center text-ink-faint">ยังไม่มีพนักงาน</li>}
            {people.map((p) => <StaffRow key={p.id} p={p} />)}
          </ul>
          <p className="mt-4 text-sm text-ink-faint">แต่ละคนมี user (ไม่ซ้ำกัน) คู่กับ PIN 6 หลักสำหรับล็อกอิน ลืม user หรือ PIN: ดู/ตั้งใหม่ให้<span className="whitespace-nowrap">ที่นี่</span> PIN เก็บแบบเข้ารหัสทางเดียว ดูย้อนหลังไม่ได้</p>
        </section>

        <div className="order-2 min-w-0 space-y-3 md:space-y-4">
          <section aria-label="ร้าน">
            <SettingsForm shop={{ name: shop.name, service: shop.serviceBp / 100, promptPayId: shop.promptPayId ?? "", footer: shop.receiptFooter ?? "" }} />
          </section>
          <DiscordSetup missing={missingBotKeys()} />
          <section className="card p-4 md:p-5" aria-labelledby="s-sec">
            <h2 id="s-sec" className="text-lg font-bold">รหัสผ่านและความปลอดภัย</h2>
            <div className="mt-3 rounded-xl bg-paper-deep p-3 text-sm text-ink-soft">
  <p>
                รหัสผ่านเจ้าของ/พนักงานและคีย์เซ็นการล็อกอิน ตั้งในตัวแปรสภาพแวดล้อม <code>OWNER_PASSWORD</code>, <code>STAFF_PASSWORD</code>, <code>AUTH_SECRET</code> ของโฮสต์
                (เช่น Vercel → Settings → Environment Variables) เปลี่ยนแล้วต้อง redeploy
              </p>
              <p className="mt-2">บิลที่ปิดไปแล้วจะ<span className="whitespace-nowrap">ไม่เปลี่ยน</span>ตามค่าบริการที่แก้<span className="whitespace-nowrap">ที่นี่</span> — ใบเสร็จเก่าคงยอดเดิมเสมอ</p>
            </div>
          </section>
        </div>
      </div>
    </PageContainer>
  );
}
