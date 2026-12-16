import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { bahtFixed } from "@/lib/money";
import { dateTime } from "@/lib/time";
import { prisma } from "@/server/db";
import { requireRole } from "@/server/session";
import { getShop } from "@/server/shop";
import { PrintButton } from "@/components/PrintButton";

export const metadata: Metadata = { title: "ใบเสร็จ" };
export const dynamic = "force-dynamic";

const METHOD = { CASH: "เงินสด", PROMPTPAY: "พร้อมเพย์", CARD: "บัตร" } as const;

export default async function ReceiptPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ print?: string }> }) {
  await requireRole("STAFF");
  const { id } = await params;
  const { print } = await searchParams;
  const [order, shop] = await Promise.all([
    prisma.order.findUnique({
      where: { id },
      include: { table: { select: { name: true } }, booth: { select: { id: true, name: true, prefix: true } }, items: { where: { status: { not: "CANCELLED" } }, orderBy: { createdAt: "asc" } } },
    }),
    getShop(),
  ]);
  if (!order || order.status !== "PAID") notFound();

  const hasService = (order.serviceAmount ?? 0) > 0;
  const hasVat = (order.vatBp ?? 0) > 0;

  return (
    <main className="min-h-dvh bg-paper-deep px-3 py-6 print:bg-white print:p-0">
      {/* thermal paper: no margins, exactly 80 mm wide */}
      <style>{"@page{size:80mm auto;margin:0}"}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[22rem] gap-2">
        <PrintButton auto={print === "1"} />
        <a href={order.booth ? `/event/${order.booth.id}` : "/shop"} className="btn flex-1">กลับหน้าขาย</a>
      </div>

      {/* 80 mm thermal paper: literal black on white, never themed */}
      <article className="num mx-auto w-[72mm] max-w-full bg-white px-3 py-4 font-mono text-[12.5px] leading-[1.5] text-black print:w-[72mm] print:max-w-none">
        <h1 className="text-center text-[17px] font-bold" style={{ fontFamily: "var(--font-display)" }}>{shop.name}</h1>
        {hasVat && <p className="text-center text-[11px]">ใบเสร็จรับเงิน / Receipt</p>}
        <hr className="my-2 border-t border-dashed border-black" />
        <div className="flex justify-between"><span>เลขที่ #{order.no}</span><span>{order.table?.name ?? order.booth?.name ?? (order.type === "TAKEAWAY" ? "กลับบ้าน" : "")}</span></div>
        {order.booth && order.queueNo != null && (
          <p className="my-1 text-center text-[11px]">
            คิวของคุณ <span className="block text-[34px] font-bold leading-none" style={{ fontFamily: "var(--font-display)" }}>{order.booth.prefix}{order.queueNo}</span>
          </p>
        )}
        <div>{dateTime(order.paidAt ?? order.createdAt)}</div>
        <hr className="my-2 border-t border-dashed border-black" />

        <table className="w-full">
          <tbody>
            {order.items.map((it) => (
              <tr key={it.id} className="align-top">
                <td className="whitespace-nowrap pr-2">{it.qty}×</td>
                <td className="w-full pr-1">{it.name}{it.note ? <span className="block text-[11px]">- {it.note}</span> : null}</td>
                <td className="text-right whitespace-nowrap">{bahtFixed(it.price * it.qty)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <hr className="my-2 border-t border-dashed border-black" />

        <Line label="รวม" value={order.subtotal ?? 0} />
        {(order.discount ?? 0) > 0 && <Line label="ส่วนลด" value={-(order.discount ?? 0)} />}
        {hasService && <Line label={`ค่าบริการ ${(order.serviceBp ?? 0) / 100}%`} value={order.serviceAmount ?? 0} />}
        {hasVat && !order.vatIncluded && <Line label={`VAT ${(order.vatBp ?? 0) / 100}%`} value={order.vatAmount ?? 0} />}
        <div className="mt-1 flex justify-between border-y border-black py-1 text-[16px] font-bold">
          <span>ยอดสุทธิ</span><span>{bahtFixed(order.total ?? 0)}</span>
        </div>
        {hasVat && order.vatIncluded && <p className="mt-1 text-[11px]">รวม VAT {(order.vatBp ?? 0) / 100}% = {bahtFixed(order.vatAmount ?? 0)}</p>}

        <div className="mt-2">
          <Line label={`ชำระโดย ${order.payMethod ? METHOD[order.payMethod] : ""}`} value={order.received ?? order.total ?? 0} />
          {order.payMethod === "CASH" && <Line label="เงินทอน" value={order.change ?? 0} />}
        </div>
        {shop.receiptFooter && (<><hr className="my-2 border-t border-dashed border-black" /><p className="text-center">{shop.receiptFooter}</p></>)}
      </article>
    </main>
  );
}

function Line({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between">
      <span>{label}</span>
      <span>{value < 0 ? "-" : ""}{bahtFixed(Math.abs(value))}</span>
    </div>
  );
}
