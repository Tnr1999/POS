import { letterOf } from "@/lib/letter";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { IconTent } from "@/components/icons";
import { boothStyle } from "@/lib/boothColor";
import { listBooths } from "@/server/catalog";
import { currentRole } from "@/server/session";

export const metadata: Metadata = { title: "เลือกบูธ" };
export const dynamic = "force-dynamic";

export default async function BoothPicker() {
  const [booths, role] = await Promise.all([listBooths({ activeOnly: true }), currentRole()]);
  return (
    <main className="mx-auto max-w-4xl px-4 py-6 md:px-6">
      <PageHeader
        title="เลือกบูธของเครื่องนี้"
        icon={<IconTent />}
        hint="เลือกครั้งเดียว แล้วกด “เพิ่มลงหน้าจอหลัก” ของเบราว์เซอร์ จะเปิดเข้าบูธนี้ได้ทันทีโดยไม่ต้องเลือกซ้ำ"
        actions={role === "OWNER" ? <Link href="/event/booths" className="btn">จัดการบูธ</Link> : undefined}
      />
      {booths.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-bd px-4 py-10 text-center text-ink-faint">
          ยังไม่มีบูธ{role === "OWNER" ? <> — <Link className="underline" href="/event/booths">สร้างบูธที่นี่</Link></> : " ให้เจ้าของร้านสร้างบูธก่อน"}
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {booths.map((b) => (
            <li key={b.id} style={boothStyle(b.prefix)}>
              <Link href={`/event/${b.id}`} className="card group block overflow-hidden transition-colors duration-150 hover:border-bd">
                <span className="tile-booth flex items-center justify-center border-t-[6px] border-[var(--color-booth)] py-6">
                  <span className="display text-booth text-7xl font-bold leading-none" aria-hidden="true">{b.prefix || letterOf(b.name)}</span>
                </span>
                <span className="block px-5 py-4">
                  <span className="display block text-xl font-semibold">{b.name}</span>
                  <span className="mt-2 flex flex-wrap gap-1.5 text-xs font-semibold">
                    <span className="rounded-full bg-paper-deep px-2.5 py-0.5 text-ink-soft">{b._count.items} เมนู</span>
                    {b.prefix && <span className="num rounded-full bg-paper-deep px-2.5 py-0.5 text-ink-soft">คิว {b.prefix}1, {b.prefix}2…</span>}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
