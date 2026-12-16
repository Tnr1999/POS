import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { AddTable, TableRow } from "@/app/(staff)/_admin/tables/TableForms";
import { PageHeader } from "@/components/PageHeader";
import { PrintButton } from "@/components/PrintButton";
import { IconTable } from "@/components/icons";
import { baseUrl } from "@/server/baseUrl";
import { listTables } from "@/server/catalog";
import { requireRole } from "@/server/session";
import { getShop } from "@/server/shop";
import { EmptyState, PageContainer } from "@/components/ui";

export const metadata: Metadata = { title: "โต๊ะและ QR" };
export const dynamic = "force-dynamic";

export default async function TablesAdmin({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  await requireRole("OWNER");
  const print = (await searchParams).view === "print";
  const [tables, base, shop] = await Promise.all([listTables(), baseUrl(), getShop()]);
  const qrs = print
    ? await Promise.all(
        tables.map(async (t) => ({
          ...t,
          svg: await QRCode.toString(`${base}/t/${t.token}`, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } }),
        })),
      )
    : [];

  return (
    <PageContainer width={print ? "lg" : "md"}>
      <div className="no-print">
        <PageHeader
          title="โต๊ะและ QR"
          icon={<IconTable />}
          hint="ลูกค้าสแกน QR ที่โต๊ะเพื่อดูเมนูและสั่งอาหาร ออเดอร์จะเข้าบิลของโต๊ะนั้นอัตโนมัติ"
          actions={
            <div className="seg" role="group" aria-label="มุมมอง">
              <Link href="/shop/tables" aria-current={print ? undefined : "page"}>โต๊ะ</Link>
              <Link href="/shop/tables?view=print" aria-current={print ? "page" : undefined}>พิมพ์ QR ทั้งหมด</Link>
            </div>
          }
        />
      </div>

      {print ? (
        <>
          <style>{"@page{size:A4;margin:10mm}"}</style>
          <div className="no-print mb-5 flex items-center gap-3">
            <PrintButton auto={false} />
            <p className="text-sm text-ink-soft">พิมพ์บน A4 แล้วตัดแปะที่โต๊ะ — ถ้าเปลี่ยนโดเมนร้าน ต้องพิมพ์ใหม่</p>
          </div>
          {qrs.length === 0 && <EmptyState icon={<IconTable />} title="ยังไม่มีโต๊ะ" hint="เพิ่มโต๊ะที่มุมมอง “โต๊ะ” ก่อน" />}
          <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 print:grid-cols-2 print:gap-3">
            {qrs.map((t) => (
              <section key={t.id} className="break-inside-avoid border-2 border-dashed border-black bg-white p-5 text-center text-black">
                <p className="text-[15px] font-bold" style={{ fontFamily: "var(--font-display)" }}>{shop.name}</p>
                <p className="mt-1 text-[34px] font-semibold leading-none" style={{ fontFamily: "var(--font-display)" }}>{t.name}</p>
                <div className="mx-auto mt-3 h-44 w-44 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: t.svg }} role="img" aria-label={`QR ${t.name}`} />
                <p className="mt-3 text-[15px] font-bold">สแกนเพื่อดูเมนูและสั่งอาหาร</p>
                <p className="text-[12px]">เปิดกล้องมือถือแล้วสแกน ไม่ต้องโหลดแอป</p>
              </section>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="card p-4"><AddTable /></div>
          <ul className="card mt-5 divide-y divide-line overflow-hidden">
            {tables.length === 0 && <li className="p-3"><EmptyState icon={<IconTable />} title="ยังไม่มีโต๊ะ" hint="เพิ่มโต๊ะแรกด้านบนได้เลย" /></li>}
            {tables.map((t) => <TableRow key={t.id} table={t} link={`${base}/t/${t.token}`} />)}
          </ul>
        </>
      )}
    </PageContainer>
  );
}
