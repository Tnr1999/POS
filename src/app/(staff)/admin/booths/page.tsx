import type { Metadata } from "next";
import Link from "next/link";
import { listBooths } from "@/server/catalog";
import { requireRole } from "@/server/session";
import { BoothForm, DeleteBooth } from "./BoothForms";

export const metadata: Metadata = { title: "บูธ" };
export const dynamic = "force-dynamic";

export default async function BoothsAdmin() {
  await requireRole("OWNER");
  const booths = await listBooths();
  return (
    <main className="mx-auto max-w-2xl px-4 py-6 md:px-6">
      <h1 className="text-2xl md:text-3xl">บูธ</h1>
      <p className="mt-2 text-ink-soft">
        แต่ละบูธมีเมนู เลขคิว และยอดขายแยกกัน หลังสร้างบูธแล้วไปที่หน้า <Link className="underline" href="/admin/menu">เมนู</Link> เพื่อกำหนดว่าเมนูไหนขายที่บูธไหน
        จากนั้นเปิดหน้า <Link className="underline" href="/booth">บูธ</Link> บนเครื่องที่จะใช้ขายและเลือกบูธของเครื่องนั้น
      </p>

      <details className="mt-5 rounded-md border-[1.5px] border-ink bg-slip">
        <summary className="btn btn-quiet min-h-12 w-full cursor-pointer justify-start px-4 text-lg">+ เพิ่มบูธ</summary>
        <div className="border-t border-line p-4"><BoothForm /></div>
      </details>

      <ul className="mt-6 divide-y divide-line border-y border-line">
        {booths.length === 0 && <li className="py-4 text-ink-faint">ยังไม่มีบูธ</li>}
        {booths.map((b) => (
          <li key={b.id}>
            <details>
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-1 py-2 hover:bg-paper-deep/50 [&::-webkit-details-marker]:hidden">
                <span className={`min-w-0 flex-1 ${b.active ? "" : "text-ink-faint line-through"}`}>{b.name}</span>
                {b.prefix && <span className="num rounded-sm bg-paper-deep px-1.5 text-xs font-bold">คิว {b.prefix}1, {b.prefix}2…</span>}
                {!b.active && <span className="rounded-sm bg-paper-deep px-1.5 text-xs font-bold">ปิด</span>}
                <span className="num text-sm text-ink-faint">{b._count.items} เมนู</span>
              </summary>
              <div className="space-y-4 border-t border-dashed border-line bg-slip p-4">
                <BoothForm booth={b} />
                <DeleteBooth id={b.id} name={b.name} />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </main>
  );
}
