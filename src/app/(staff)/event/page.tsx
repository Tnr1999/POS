import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BoothMemory } from "./BoothMemory";
import { BoothChoices } from "./BoothChoices";
import { PageHeader } from "@/components/PageHeader";
import { IconReceipt, IconTent } from "@/components/icons";
import { listBooths } from "@/server/catalog";
import { currentRole } from "@/server/session";
import { EmptyState, PageContainer } from "@/components/ui";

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
        <BoothChoices booths={booths.map((b) => ({ id: b.id, name: b.name, prefix: b.prefix, items: b._count.items }))} />
      )}
    </PageContainer>
  );
}
