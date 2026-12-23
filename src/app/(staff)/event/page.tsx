import { letterOf } from "@/lib/letter";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BoothMemory } from "./BoothMemory";
import { PageHeader } from "@/components/PageHeader";
import { IconTent } from "@/components/icons";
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
      <PageHeader
        title="เลือกบูธของเครื่องนี้"
        hint="เลือกครั้งเดียว แล้วกด “เพิ่มลงหน้าจอหลัก” ของเบราว์เซอร์ จะเปิดเข้าบูธนี้ได้ทันทีโดยไม่ต้องเลือกซ้ำ"
        actions={role === "OWNER" ? <Link href="/event/booths" className="btn">จัดการบูธ</Link> : undefined}
      />
      <BoothMemory active={booths.map((b) => ({ id: b.id, name: b.name }))} auto={!pick} />
      {booths.length === 0 ? (
        <EmptyState icon={<IconTent />} title="ยังไม่มีบูธ" hint={role === "OWNER" ? undefined : "ให้เจ้าของร้านสร้างบูธก่อน"} action={role === "OWNER" ? <Link className="btn btn-brand" href="/event/booths">สร้างบูธ</Link> : undefined} />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {booths.map((b) => (
            <li key={b.id} style={boothStyle(b.prefix)}>
              <Link href={`/event/${b.id}`} className="card group flex items-center gap-4 p-4 transition-colors duration-150 hover:border-brand">
                <span className="bg-booth display grid h-16 w-16 shrink-0 place-items-center rounded-2xl text-3xl font-bold leading-none" aria-hidden="true">{b.prefix || letterOf(b.name)}</span>
                <span className="min-w-0">
                  <span className="display block truncate text-xl font-semibold">{b.name}</span>
                  <span className="mt-1.5 flex flex-wrap gap-1.5">
                    <Badge>{b._count.items} เมนู</Badge>
                    {b.prefix && <Badge className="num">คิว {b.prefix}1, {b.prefix}2…</Badge>}
                    <Badge tone="ok">เปิดขาย</Badge>
                  </span>
                </span>
                <span className="btn btn-brand ml-auto hidden shrink-0 sm:inline-flex" aria-hidden="true">เข้าบูธนี้</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PageContainer>
  );
}
