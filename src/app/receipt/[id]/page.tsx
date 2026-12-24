import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { baht } from "@/lib/money";
import { clock, shortDay } from "@/lib/time";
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

  const paid = order.paidAt ?? order.createdAt;
  const when = `${shortDay(new Date(paid.getTime() + 7 * 3600_000).toISOString().slice(0, 10))} ${clock(paid)}`;
  const hasService = (order.serviceAmount ?? 0) > 0;

  return (
    <main data-area={order.booth ? "event" : "shop"} className="flex min-h-dvh flex-col justify-center gap-5 bg-paper-deep px-4 py-6 print:block print:bg-white print:p-0">
      {/* thermal paper: no margins, exactly 80 mm wide */}
      <style>{"@page{size:80mm auto;margin:0}"}</style>
      {/* 80 mm thermal paper: literal black on white, never themed */}
      <article className="num mx-auto w-[21.25rem] max-w-full rounded-md bg-[#fffdf8] px-[22px] py-6 text-sm leading-[1.6] text-[#2b211a] shadow-[0_8px_30px_-10px_rgb(0_0_0/.35)] print:w-[72mm] print:max-w-none print:rounded-none print:bg-white print:px-3 print:py-4 print:text-[12.5px] print:leading-[1.5] print:text-black print:shadow-none">
        <div className="text-center">
          <h1 className="text-[17px] font-bold">{shop.name}</h1>
          {(order.table?.name || order.booth?.name || order.type === "TAKEAWAY") && <div className="text-[13px]">{order.booth ? (order.booth.name.trim().startsWith("บูธ") ? order.booth.name.trim() : `บูธ ${order.booth.name}`) : order.table?.name ?? "กลับบ้าน"}</div>}
          <div className="text-[13px]">ใบเสร็จ เลขที่ {String(order.no).padStart(4, "0")} · {when}</div>
        </div>
        {order.booth && order.queueNo != null && (
          <div className="mt-3 text-center">
            <div className="text-[13px]">คิวของคุณ</div>
            <div className="text-[44px] font-bold leading-[1.1]">{order.booth.prefix}{order.queueNo}</div>
          </div>
        )}
        <Rule />
        {order.items.map((it) => (
          <div key={it.id} className="flex justify-between gap-3">
            <span className="min-w-0">{it.qty} × {it.name}{it.note ? <span className="block text-[12px] opacity-75">- {it.note}</span> : null}</span>
            <span className="whitespace-nowrap">฿{baht(it.price * it.qty)}</span>
          </div>
        ))}
        <Rule />
        <Line label="รวม" value={order.subtotal ?? 0} />
        {(order.discount ?? 0) > 0 && <Line label="ส่วนลด" value={-(order.discount ?? 0)} />}
        {hasService && <Line label={`ค่าบริการ ${(order.serviceBp ?? 0) / 100}%`} value={order.serviceAmount ?? 0} />}
        <div className="flex justify-between text-[16px] font-bold print:text-[15px]"><span>ยอดสุทธิ</span><span className="whitespace-nowrap">฿{baht(order.total ?? 0)}</span></div>
        <Rule />
        {order.payments.length > 1 ? (
          order.payments.map((p) => <Line key={p.id} label={`ชำระโดย ${METHOD[p.method]}`} value={p.received} />)
        ) : (
          <>
            <div className="flex justify-between"><span>ชำระโดย</span><span>{order.payMethod ? METHOD[order.payMethod] : ""}</span></div>
            <Line label="รับมา" value={order.received ?? order.total ?? 0} />
          </>
        )}
        {(order.change ?? 0) > 0 && (order.payMethod === "CASH" || order.payments.length > 1) && <Line label="เงินทอน" value={order.change ?? 0} />}
        <Rule />
        <p className="text-center text-[13px]">{shop.receiptFooter || "ขอบคุณที่อุดหนุน"}</p>
      </article>
      <div className="no-print mx-auto flex max-w-[22rem] justify-center gap-3">
        <PrintButton auto={print === "1"} />
        <a href={order.booth ? `/event/${order.booth.id}` : "/shop"} className="btn btn-brand btn-lg">กลับหน้าขาย</a>
      </div>
    </main>
  );
}

function Rule() {
  return <hr className="my-2.5 border-0 border-t-[1.5px] border-dashed border-[#c9bba6] print:border-black" />;
}

function Line({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between">
      <span>{label}</span>
      <span className="whitespace-nowrap">{value < 0 ? "−" : ""}฿{baht(Math.abs(value))}</span>
    </div>
  );
}
