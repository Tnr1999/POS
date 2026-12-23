import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BoothMemory } from "./BoothMemory";
import { PageHeader } from "@/components/PageHeader";
import { IconArrowRight, IconReceipt, IconTent } from "@/components/icons";
import { boothStyle } from "@/lib/boothColor";
import { listBooths } from "@/server/catalog";
import { currentRole } from "@/server/session";
import { Badge, EmptyState, PageContainer } from "@/components/ui";

export const metadata: Metadata = { title: "เลือกบูธ" };
export const dynamic = "force-dynamic";

export default async function BoothPicker({ searchParams }: { searchParams: Promise<{ pick?: string }> }) {
  const [booths, role, sp] = await Promise.all([listBooths({ activeOnly: true }), currentRole(), searchParams]);
  const pick = sp.pick === "1";
  // one active booth: nothing to choose
  if (!pick && booths.length === 1) redirect(`/event/${booths[0].id}`);
  return (
    <PageContainer width="lg">
      <PageHeader quiet title="เลือกบูธของเครื่องนี้" />
      <p className="mb-4 flex items-start gap-3 rounded-2xl bg-paper-deep px-4 py-3 text-[0.9375rem] leading-[1.6] text-ink-soft"><IconReceipt width={20} height={20} aria-hidden="true" className="mt-0.5 shrink-0" />เลือกครั้งเดียว เครื่องนี้จะจำบูธไว้ ครั้งหน้าเปิดแล้วเข้าหน้าขายเลย ถ้าใช้ iPhone กด แชร์ แล้ว เพิ่มลงหน้าจอหลัก</p>
      {role === "OWNER" && <div className="mb-3 flex justify-end"><Link href="/event/booths" className="btn btn-sm">จัดการบูธ</Link></div>}
      <BoothMemory active={booths.map((b) => ({ id: b.id, name: b.name }))} auto={!pick} />
      {booths.length === 0 ? (
        <EmptyState icon={<IconTent />} title="ยังไม่มีบูธ" hint={role === "OWNER" ? undefined : "ให้เจ้าของร้านสร้างบูธก่อน"} action={role === "OWNER" ? <Link className="btn btn-brand" href="/event/booths">สร้างบูธ</Link> : undefined} />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {booths.map((b) => (
            <li key={b.id} style={boothStyle(b.prefix)}>
              <Link href={`/event/${b.id}`} className="group flex min-h-[9.5rem] flex-col gap-1 rounded-[18px] bg-slip p-4 shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)] transition-shadow duration-150 hover:shadow-[0_0_0_2px_var(--color-brand)]">
                <span className="flex items-center justify-between"><IconTent width={24} height={24} aria-hidden="true" /><Badge tone="ok">เปิดขาย</Badge></span>
                <span className="mt-3 block text-[1.0625rem] font-bold leading-[1.45] [overflow-wrap:anywhere]">{b.name}</span>
                <span className="num text-sm text-ink-soft">{b.prefix ? `คิว ${b.prefix} · ` : ""}{b._count.items} เมนู</span>
                <span className="mt-auto inline-flex items-center gap-1.5 self-end pt-2 font-bold text-brand">เข้าบูธนี้ <IconArrowRight width={18} height={18} aria-hidden="true" /></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PageContainer>
  );
}
