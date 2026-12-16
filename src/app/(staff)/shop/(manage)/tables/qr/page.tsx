import type { Metadata } from "next";
import QRCode from "qrcode";
import { PrintButton } from "@/components/PrintButton";
import { baseUrl } from "@/server/baseUrl";
import { listTables } from "@/server/catalog";
import { requireRole } from "@/server/session";
import { getShop } from "@/server/shop";

export const metadata: Metadata = { title: "พิมพ์ QR โต๊ะ" };
export const dynamic = "force-dynamic";

export default async function QrSheet() {
  await requireRole("OWNER");
  const [tables, base, shop] = await Promise.all([listTables(), baseUrl(), getShop()]);
  const qrs = await Promise.all(
    tables.map(async (t) => ({
      ...t,
      svg: await QRCode.toString(`${base}/t/${t.token}`, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } }),
    })),
  );

  return (
    <main className="min-h-dvh bg-paper-deep px-4 py-6 print:bg-white print:p-0">
      <style>{"@page{size:A4;margin:10mm}"}</style>
      <div className="no-print mx-auto mb-5 flex max-w-3xl items-center gap-3">
        <PrintButton auto={false} />
        <p className="text-sm text-ink-soft">พิมพ์บน A4 แล้วตัดแปะที่โต๊ะ — ถ้าเปลี่ยนโดเมนร้าน ต้องพิมพ์ใหม่</p>
      </div>
      {qrs.length === 0 && <p className="text-center">ยังไม่มีโต๊ะ</p>}
      <div className="mx-auto grid max-w-3xl grid-cols-1 gap-4 min-[480px]:grid-cols-2 print:max-w-none print:gap-3">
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
    </main>
  );
}
