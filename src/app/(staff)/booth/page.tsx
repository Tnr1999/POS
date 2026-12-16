import type { Metadata } from "next";
import Link from "next/link";
import { boothStyle } from "@/lib/boothColor";
import { listBooths } from "@/server/catalog";
import { currentRole } from "@/server/session";

export const metadata: Metadata = { title: "เลือกบูธ" };
export const dynamic = "force-dynamic";

export default async function BoothPicker() {
  const [booths, role] = await Promise.all([listBooths({ activeOnly: true }), currentRole()]);
  return (
    <main className="mx-auto max-w-4xl px-4 py-6 md:px-6">
      <h1 className="text-2xl md:text-3xl">เลือกบูธของเครื่องนี้</h1>
      <p className="mt-2 text-ink-soft">เลือกครั้งเดียว แล้วกด “เพิ่มลงหน้าจอหลัก” ของเบราว์เซอร์ จะเปิดเข้าบูธนี้ได้ทันทีโดยไม่ต้องเลือกซ้ำ</p>
      {booths.length === 0 ? (
        <p className="mt-8 rounded-2xl border-2 border-dashed border-bd px-4 py-10 text-center text-ink-faint">
          ยังไม่มีบูธ{role === "OWNER" ? <> — <Link className="underline" href="/admin/booths">สร้างบูธที่นี่</Link></> : " ให้เจ้าของร้านสร้างบูธก่อน"}
        </p>
      ) : (
        <ul className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {booths.map((b) => (
            <li key={b.id} style={boothStyle(b.prefix)}>
              <Link href={`/booth/${b.id}`} className="card card-lift block overflow-hidden !border-t-[12px] !border-t-[var(--color-booth)] transition hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none">
                <span className="tile-booth flex items-center justify-center py-5">
                  <span className="display text-booth text-[96px] font-bold leading-none" aria-hidden="true">{b.prefix || Array.from(b.name)[0]}</span>
                </span>
                <span className="block border-t-2 border-bd px-5 py-4">
                  <span className="display block text-2xl font-semibold">{b.name}</span>
                  <span className="mt-2 flex flex-wrap gap-1.5 text-xs font-semibold">
                    <span className="rounded-md border-2 border-bd px-2 py-0.5">{b._count.items} เมนู</span>
                    {b.prefix && <span className="num rounded-md border-2 border-bd px-2 py-0.5">คิว {b.prefix}1, {b.prefix}2…</span>}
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
