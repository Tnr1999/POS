import type { Metadata } from "next";
import Link from "next/link";
import { AddTable, TableRow } from "@/app/(staff)/_admin/tables/TableForms";
import { PageHeader } from "@/components/PageHeader";
import { IconQr, IconTable } from "@/components/icons";
import { baseUrl } from "@/server/baseUrl";
import { listTables } from "@/server/catalog";
import { requireRole } from "@/server/session";
import { EmptyState, PageContainer } from "@/components/ui";

export const metadata: Metadata = { title: "โต๊ะและ QR" };
export const dynamic = "force-dynamic";

export default async function TablesAdmin() {
  await requireRole("OWNER");
  const [tables, base] = await Promise.all([listTables(), baseUrl()]);
  return (
    <PageContainer width="md">
      <PageHeader
        title="โต๊ะและ QR"
        icon={<IconTable />}
        back={{ href: "/shop/manage", label: "จัดการ" }}
        hint="ลูกค้าสแกน QR ที่โต๊ะเพื่อดูเมนูและสั่งอาหาร ออเดอร์จะเข้าบิลของโต๊ะนั้นอัตโนมัติ"
        actions={<Link href="/shop/tables/qr" className="btn btn-ink" target="_blank"><IconQr width={20} height={20} aria-hidden="true" /> พิมพ์ QR ทุกโต๊ะ</Link>}
      />
      <div className="card p-4"><AddTable /></div>
      <ul className="card mt-5 divide-y divide-line overflow-hidden">
        {tables.length === 0 && <li className="p-3"><EmptyState icon={<IconTable />} title="ยังไม่มีโต๊ะ" hint="เพิ่มโต๊ะแรกด้านบนได้เลย" /></li>}
        {tables.map((t) => <TableRow key={t.id} table={t} link={`${base}/t/${t.token}`} />)}
      </ul>
    </PageContainer>
  );
}
