import { letterOf } from "@/lib/letter";
import type { Metadata } from "next";
import { BoothForm, BoothSwitch, DeleteBooth } from "@/app/(staff)/_admin/booths/BoothForms";
import { PageHeader } from "@/components/PageHeader";
import { IconPlus, IconTent } from "@/components/icons";
import { boothColor } from "@/lib/boothColor";
import { listBooths } from "@/server/catalog";
import { requireRole } from "@/server/session";
import { PageContainer } from "@/components/ui";

export const metadata: Metadata = { title: "บูธ" };
export const dynamic = "force-dynamic";

export default async function BoothsAdmin() {
  await requireRole("OWNER");
  const booths = await listBooths();
  return (
    <PageContainer width="md">
      <PageHeader
        title="บูธ"
        icon={<IconTent />}
        hint="แต่ละบูธมีเมนู เลขคิว และยอดขายแยกกัน สร้างบูธแล้วไปเพิ่มเมนูที่หน้า “เมนูของบูธ” จากนั้นเปิดหน้า “ขาย” บนเครื่องของบูธนั้น"
      />
      <details className="card overflow-hidden">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 font-semibold [&::-webkit-details-marker]:hidden">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand text-onbrand" aria-hidden="true"><IconPlus width={20} height={20} /></span> เพิ่มบูธ
        </summary>
        <div className="border-t border-line bg-paper p-4"><BoothForm /></div>
      </details>

      <ul className="card mt-6 divide-y divide-line overflow-hidden">
        {booths.length === 0 && <li className="px-4 py-8 text-center text-ink-faint">ยังไม่มีบูธ</li>}
        {booths.map((b) => (
          <li key={b.id} className="relative">
            <div className="absolute right-12 top-2.5 z-10"><BoothSwitch booth={{ id: b.id, name: b.name, prefix: b.prefix, active: b.active }} /></div>
            <details className="group">
              <summary className="relative flex min-h-16 cursor-pointer list-none items-center gap-3 py-2 pl-4 pr-32 hover:bg-paper-deep/60 sm:pr-44 [&::-webkit-details-marker]:hidden">
                <span className="display grid h-11 w-11 shrink-0 place-items-center rounded-xl text-xl font-bold text-white" style={{ background: boothColor(b.prefix) }} aria-hidden="true">{b.prefix || letterOf(b.name)}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block font-medium ${b.active ? "" : "text-ink-faint line-through"}`}>{b.name}</span>
                  <span className="num text-sm text-ink-faint">{b._count.items} เมนู{b.prefix ? ` · คิว ${b.prefix}1, ${b.prefix}2…` : ""}</span>
                </span>
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-ink-faint transition-transform group-open:rotate-90" aria-hidden="true">›</span>
              </summary>
              <div className="space-y-4 border-t border-line bg-paper p-4">
                <BoothForm booth={b} />
                <DeleteBooth id={b.id} name={b.name} />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </PageContainer>
  );
}
