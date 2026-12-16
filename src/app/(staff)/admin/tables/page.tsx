import type { Metadata } from "next";
import Link from "next/link";
import { IconQr } from "@/components/icons";
import { baseUrl } from "@/server/baseUrl";
import { listTables } from "@/server/catalog";
import { requireRole } from "@/server/session";
import { AddTable, TableRow } from "./TableForms";

export const metadata: Metadata = { title: "โต๊ะและ QR" };
export const dynamic = "force-dynamic";

export default async function TablesAdmin() {
  await requireRole("OWNER");
  const [tables, base] = await Promise.all([listTables(), baseUrl()]);
  return (
    <main className="mx-auto max-w-3xl px-4 py-6 md:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl md:text-3xl">โต๊ะและ QR</h1>
        <Link href="/admin/tables/qr" className="btn btn-ink" target="_blank"><IconQr width={20} height={20} /> พิมพ์ QR ทุกโต๊ะ</Link>
      </div>
      <p className="mt-2 text-ink-soft">ลูกค้าสแกน QR ที่โต๊ะเพื่อดูเมนูและสั่งอาหาร ออเดอร์จะเข้าบิลของโต๊ะนั้นอัตโนมัติ</p>

      <div className="mt-5 rounded-md border-[1.5px] border-ink bg-slip p-4"><AddTable /></div>

      <ul className="mt-6 divide-y divide-line border-y border-line">
        {tables.length === 0 && <li className="py-6 text-center text-ink-faint">ยังไม่มีโต๊ะ เพิ่มโต๊ะแรกด้านบนได้เลย</li>}
        {tables.map((t) => <TableRow key={t.id} table={t} link={`${base}/t/${t.token}`} />)}
      </ul>
    </main>
  );
}
