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

const METHOD = { CASH: "เงินสด", PROMPTPAY: "พร้อมเพย์", CARD: "บัตร" } as const; // CARD: bills paid before card was removed

export default async function ReceiptPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ print?: string }> }) {
  await requireRole("STAFF");
  const { id } = await params;
  const { print } = await searchParams;
  const [order, shop] = await Promise.all([
    prisma.order.findUnique({
      where: { id },
      include: { table: { select: { name: true } }, booth: { select: { id: true, name: true, prefix: true } }, items: { where: { status: { not: "CANCELLED" } }, orderBy: { createdAt: "asc" } }, payments: { orderBy: { createdAt: "asc" } } },
    }),
    getShop(),
  ]);
  if (!order || order.status !== "PAID") notFound();

  const hasService = (order.serviceAmount ?? 0) > 0;

  return (
    <main data-area={order.booth ? "event" : "shop"} className="flex min-h-dvh flex-col justify-center gap-5 bg-paper-deep px-4 py-6 print:block print:bg-white print:p-0">
      {/* thermal paper: no margins, exactly 80 mm wide */}
      <style>{"@page{size:80mm auto;margin:0}"}</style>
      {/* 80 mm thermal paper: literal black on white, never themed */}
      <article className="num mx-auto w-[21.25rem] max-w-full rounded-md bg-[#fffdf8] px-[22px] py-6 text-sm leading-[1.6] text-[#2b211a] shadow-[0_8px_30px_-10px_rgb(0_0_0/.35)] print:w-[72mm] print:max-w-none print:rounded-none print:bg-white print:px-3 print:py-4 print:text-[12.5px] print:leading-[1.5] print:text-black print:shadow-none">
        <h1 className="text-center text-[17px] font-bold" style={{ fontFamily: "var(--font-display)" }}>{shop.name}</h1>
        <hr className="my-2 border-t-[1.5px] border-dashed border-[#c9bba6] print:border-black" />
        <div className="flex justify-between"><span>เลขที่ #{order.no}</span><span>{order.table?.name ?? order.booth?.name ?? (order.type === "TAKEAWAY" ? "กลับบ้าน" : "")}</span></div>
        {order.booth && order.queueNo != null && (
          <p className="my-1 text-center text-[11px]">
            คิวของคุณ <span className="block text-[34px] font-bold leading-none" style={{ fontFamily: "var(--font-display)" }}>{order.booth.prefix}{order.queueNo}</span>
          </p>
        )}
        <div>{dateTime(order.paidAt ?? order.createdAt)}</div>
        <hr className="my-2 border-t-[1.5px] border-dashed border-[#c9bba6] print:border-black" />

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
        <hr className="my-2 border-t-[1.5px] border-dashed border-[#c9bba6] print:border-black" />

        <Line label="รวม" value={order.subtotal ?? 0} />
        {(order.discount ?? 0) > 0 && <Line label="ส่วนลด" value={-(order.discount ?? 0)} />}
        {hasService && <Line label={`ค่าบริการ ${(order.serviceBp ?? 0) / 100}%`} value={order.serviceAmount ?? 0} />}
        <div className="mt-1 flex justify-between border-y border-black py-1 text-[16px] font-bold">
          <span>ยอดสุทธิ</span><span>{bahtFixed(order.total ?? 0)}</span>
        </div>

        <div className="mt-2">
          {order.payments.length > 1 ? (
            order.payments.map((p) => <Line key={p.id} label={`ชำระโดย ${METHOD[p.method]}`} value={p.received} />)
          ) : (
            <Line label={`ชำระโดย ${order.payMethod ? METHOD[order.payMethod] : ""}`} value={order.received ?? order.total ?? 0} />
          )}
          {(order.change ?? 0) > 0 && (order.payMethod === "CASH" || order.payments.length > 1) && <Line label="เงินทอน" value={order.change ?? 0} />}
        </div>
        {shop.receiptFooter && (<><hr className="my-2 border-t-[1.5px] border-dashed border-[#c9bba6] print:border-black" /><p className="text-center">{shop.receiptFooter}</p></>)}
      </article>
      <div className="no-print mx-auto flex max-w-[22rem] justify-center gap-3">
        <PrintButton auto={print === "1"} />
        <a href={order.booth ? `/event/${order.booth.id}` : "/shop"} className="btn btn-brand btn-lg">กลับหน้าขาย</a>
      </div>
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
