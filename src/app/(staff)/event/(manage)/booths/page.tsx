import type { Metadata } from "next";
import { ManageActions } from "@/components/admin/ManageActions";
import { AddBooth, BoothsManager } from "@/app/(staff)/_admin/booths/BoothForms";
import { listBooths } from "@/server/catalog";
import { requireRole } from "@/server/session";
import { PageContainer } from "@/components/ui";

export const metadata: Metadata = { title: "บูธ" };
export const dynamic = "force-dynamic";

export default async function BoothsAdmin() {
  await requireRole("OWNER");
  const booths = await listBooths();
  return (
    <PageContainer width="tool">
      <div className="mb-3 flex items-center gap-3">
        <p className="mr-auto min-w-0 text-ink-soft">แต่ละบูธมีเมนู เลขคิว และยอดขายแยกกัน เพิ่มบูธแล้วไปเพิ่มเมนูที่แท็บ “เมนูบูธ”</p>
        <ManageActions><AddBooth /></ManageActions>
      </div>
      <BoothsManager booths={booths.map((b) => ({ id: b.id, name: b.name, prefix: b.prefix, active: b.active, menuCount: b._count.items }))} />
    </PageContainer>
  );
}
