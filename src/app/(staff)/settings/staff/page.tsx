import type { Metadata } from "next";
import { AddStaffForm, StaffRow } from "@/app/(staff)/_admin/settings/StaffForms";
import { PageHeader } from "@/components/PageHeader";
import { IconSliders } from "@/components/icons";
import { requireRole } from "@/server/session";
import { listStaff } from "@/server/staff";
import { PageContainer } from "@/components/ui";

export const metadata: Metadata = { title: "พนักงานและ PIN" };
export const dynamic = "force-dynamic";

export default async function StaffPage() {
  await requireRole("OWNER");
  const people = await listStaff();
  const on = people.some((p) => p.active);
  return (
    <PageContainer width="sm">
      <PageHeader
        title="พนักงานและ PIN"
        icon={<IconSliders />}
        back={{ href: "/settings", label: "ตั้งค่า" }}
        hint="แต่ละคนมี PIN ของตัวเอง ใช้ PIN เป็นรหัสเข้าระบบได้เลย และกำหนดได้ว่าเข้าได้เฉพาะออกบูธ เฉพาะร้านอาหาร หรือทั้งสองฝั่ง ระบบจะรู้ว่าใครขายหรือยกเลิกบิล ถ้ายังไม่มีใครในรายชื่อ ทุกคนใช้รหัสผ่านร้านเหมือนเดิม"
      />
      <p className={`mb-5 rounded-xl px-4 py-2.5 text-sm font-medium ${on ? "bg-herb-wash text-ok" : "bg-paper-deep text-ink-soft"}`} role="status">
        {on ? "เปิดใช้อยู่ — พนักงานเข้าด้วย PIN ของตัวเอง รหัสผ่านพนักงานกลางของร้านเลิกใช้ได้ (รหัสผ่านเจ้าของยังใช้ได้เสมอ) ปิดทุกคนเพื่อกลับไปแบบเดิม" : "ยังไม่ได้เปิดใช้ — เพิ่มพนักงานคนแรกเพื่อเริ่มใช้"}
      </p>
      <div className="card p-5"><AddStaffForm /></div>
      <h2 className="mb-3 mt-8 text-lg font-semibold">รายชื่อ</h2>
      <ul className="card divide-y divide-line overflow-hidden">
        {people.length === 0 && <li className="px-4 py-6 text-center text-ink-faint">ยังไม่มีพนักงาน</li>}
        {people.map((p) => <StaffRow key={p.id} p={p} />)}
      </ul>
      <p className="mt-4 text-sm text-ink-faint">แต่ละคนต้องใช้ PIN ไม่ซ้ำกัน เพราะระบบดูจาก PIN อย่างเดียวว่าใครขาย ลืม PIN: ให้เจ้าของตั้งใหม่ให้ที่นี่ PIN เก็บแบบเข้ารหัสทางเดียว ดูย้อนหลังไม่ได้</p>
    </PageContainer>
  );
}
