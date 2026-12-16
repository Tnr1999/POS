import type { Metadata } from "next";
import Link from "next/link";
import { IconBag } from "@/components/icons";
import { listBooths } from "@/server/catalog";
import { currentRole } from "@/server/session";

export const metadata: Metadata = { title: "เลือกบูธ" };
export const dynamic = "force-dynamic";

export default async function BoothPicker() {
  const [booths, role] = await Promise.all([listBooths({ activeOnly: true }), currentRole()]);
  return (
    <main className="mx-auto max-w-2xl px-4 py-6 md:px-6">
      <h1 className="text-2xl md:text-3xl">เลือกบูธของเครื่องนี้</h1>
      <p className="mt-2 text-ink-soft">เลือกครั้งเดียว แล้วกด “เพิ่มลงหน้าจอหลัก” ของเบราว์เซอร์ จะเปิดเข้าบูธนี้ได้ทันทีโดยไม่ต้องเลือกซ้ำ</p>
      {booths.length === 0 ? (
        <p className="mt-8 rounded-md border-[1.5px] border-dashed border-line px-4 py-10 text-center text-ink-faint">
          ยังไม่มีบูธ{role === "OWNER" ? <> — <Link className="underline" href="/admin/booths">สร้างบูธที่นี่</Link></> : " ให้เจ้าของร้านสร้างบูธก่อน"}
        </p>
      ) : (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {booths.map((b) => (
            <li key={b.id}>
              <Link href={`/booth/${b.id}`} className="flex min-h-24 items-center gap-4 rounded-md border-[1.5px] border-ink bg-slip px-5 py-4 hover:bg-paper-deep/60">
                <IconBag width={28} height={28} />
                <span>
                  <span className="display block text-xl">{b.name}</span>
                  <span className="block text-sm text-ink-faint">{b._count.items} เมนู{b.prefix ? ` · คิว ${b.prefix}1…` : ""}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
