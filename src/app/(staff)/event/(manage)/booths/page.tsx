import type { Metadata } from "next";
import { AddBooth, BoothRow } from "@/app/(staff)/_admin/booths/BoothForms";
import { PageHeader } from "@/components/PageHeader";
import { listBooths } from "@/server/catalog";
import { requireRole } from "@/server/session";
import { PageContainer } from "@/components/ui";

export const metadata: Metadata = { title: "บูธ" };
export const dynamic = "force-dynamic";

export default async function BoothsAdmin() {
  await requireRole("OWNER");
  const booths = await listBooths();
  return (
    <PageContainer width="lg">
      <PageHeader
        title="บูธ"
        hint="แต่ละบูธมีเมนู เลขคิว และยอดขายแยกกัน เพิ่มบูธแล้วไปเพิ่มเมนูที่หน้า “เมนู” จากนั้นเปิดหน้า “ขาย” บนเครื่องของบูธนั้น"
        actions={<AddBooth />}
      />
      <ul className="card divide-y divide-line overflow-hidden lg:max-w-3xl">
        {booths.length === 0 && <li className="px-4 py-8 text-center text-ink-faint">ยังไม่มีบูธ</li>}
        {booths.map((b) => <BoothRow key={b.id} booth={{ id: b.id, name: b.name, prefix: b.prefix, active: b.active }} menuCount={b._count.items} />)}
      </ul>
    </PageContainer>
  );
}
