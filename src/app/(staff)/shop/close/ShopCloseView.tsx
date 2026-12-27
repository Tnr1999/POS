"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CashClosePanel, type CloseRow } from "@/components/CashClose";
import { baht } from "@/lib/money";
import { clock } from "@/lib/time";
import { VoidSheet } from "../../event/[id]/VoidSheet";
import { closeEmptyTableAction, refundShopAction, saveShopCloseAction } from "../actions";

type Bill = { id: string; no: number; table: string | null; total: number; paidAt: string; payments: { method: string; amount: number }[] };
const METHOD: Record<string, string> = { CASH: "เงินสด", PROMPTPAY: "พร้อมเพย์", CARD: "บัตร" };
const payText = (p: Bill["payments"]) => p.map((x) => (p.length > 1 ? `${METHOD[x.method] ?? x.method} ฿${baht(x.amount)}` : METHOD[x.method] ?? x.method)).join(" + ");

/** The drawer count (right column of the closing page). */
export function ShopClosePanel({ cashSales, closes, today }: { cashSales: number; closes: CloseRow[]; today: string }) {
  return (
    <CashClosePanel
      save={(v) => saveShopCloseAction(v)}
      cashSales={cashSales} closes={closes} today={today} what="ร้าน"
      hint="บันทึกไว้ในรายงานร้าน เจ้าของเห็น ไม่ต้องตามหาตอนนี้"
    />
  );
}

/** Tables still open when the day ends. One opened and never ordered at can be closed here; one with dishes needs its bill paid or cancelled first. */
export function ShopOpenTables({ tables }: { tables: { id: string; name: string; hasItems: boolean }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (tables.length === 0) return null;
  async function close(t: { id: string; name: string }) {
    if (!window.confirm(`ปิด${t.name}?\nยังไม่มีรายการ QR ใบนี้จะใช้ไม่ได้`)) return;
    setBusy(t.id); setError(null);
    const r = await closeEmptyTableAction(t.id).catch(() => null);
    setBusy(null);
    if (!r) setError("เน็ตหลุด ลองอีกครั้ง"); else if (!r.ok) setError(r.error); else router.refresh();
  }
  return (
    <section className="card min-w-0 border-mustard p-4 md:p-5" aria-labelledby="open-tables-h">
      <h2 id="open-tables-h" className="text-lg font-semibold">โต๊ะที่ยังเปิดค้าง · {tables.length}</h2>
      <p className="mt-1 text-sm text-ink-soft">ปิดโต๊ะที่ไม่มีรายการได้ที่นี่ โต๊ะที่มีรายการ ต้องรับเงินหรือยกเลิกบิลก่อน</p>
      {error && <p role="alert" className="mt-2 font-bold text-chili-deep">{error}</p>}
      <ul className="mt-2 divide-y divide-line">
        {tables.map((t) => (
          <li key={t.id} className="flex min-h-14 items-center gap-3 py-2">
            <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{t.name}</b><span className="text-sm text-ink-soft">{t.hasItems ? "มีบิลค้าง" : "เปิดแล้ว ยังไม่สั่ง"}</span></span>
            {t.hasItems ? <a className="btn btn-sm" href={`/shop?table=${t.id}`}>ไปที่โต๊ะ</a> : <button type="button" className="btn btn-sm" onClick={() => close(t)} disabled={busy === t.id}>ปิดโต๊ะ</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Today's paid bills with a way to take one back (top of the left column). */
export function ShopCloseBills({ bills }: { bills: Bill[] }) {
  const [refund, setRefund] = useState<Bill | null>(null);
  const router = useRouter();
  return (
    <>
      <section className="card min-w-0 p-4 md:p-5" aria-labelledby="bills-h">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="bills-h" className="text-lg font-semibold">บิลวันนี้</h2>
          <span className="text-sm text-ink-faint">{bills.length >= 500 ? "แสดง 500 บิลล่าสุด" : `${bills.length} บิล`}</span>
        </div>
        <div className="mt-3">
        {bills.length === 0 ? (
          <p className="text-ink-faint">ยังไม่มีบิลที่จ่ายแล้ววันนี้</p>
        ) : (
          <ul className="num divide-y divide-line">
            {bills.map((b) => (
              <li key={b.id} className="py-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <b className="min-w-0 truncate font-semibold">{b.table ?? `กลับบ้าน #${b.no}`}</b>
                  <span className="display shrink-0 whitespace-nowrap text-right">฿{baht(b.total)}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="mr-auto min-w-0 text-sm text-ink-faint">{clock(b.paidAt)} · {payText(b.payments)}</span>
                  <a className="btn btn-sm" href={`/receipt/${b.id}?print=1`} target="_blank" rel="noopener">ใบเสร็จ</a>
                  <button type="button" className="btn btn-sm btn-quiet !text-chili-deep" onClick={() => setRefund(b)}>คืนเงิน</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        </div>
      </section>
      <VoidSheet
        open={refund !== null} onClose={() => setRefund(null)}
        verb="คืนเงินบิล" label={refund ? refund.table ?? `#${refund.no}` : ""} total={refund ? baht(refund.total) : ""}
        body={refund ? `คืนเงิน ฿${baht(refund.total)} ให้ลูกค้า บิลนี้จะไม่ถูกนับในยอดขาย สต็อกกลับคืนเฉพาะรายการที่ยังไม่เสิร์ฟ` : undefined}
        onConfirm={async (reason) => {
          if (!refund) return { ok: false };
          const r = await refundShopAction(refund.id, reason);
          if (!r.ok) return { ok: false, error: r.error };
          router.refresh();
          return r.changed ? { ok: true, message: "คืนเงินแล้ว บันทึกในประวัติแล้ว" } : { ok: false, error: "บิลนี้ถูกจัดการไปแล้ว" };
        }}
      />
    </>
  );
}
