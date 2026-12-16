"use client";

import { useMemo, useState, useTransition } from "react";
import { QrSvg } from "@/components/QrSvg";
import { Sheet } from "@/components/Sheet";
import { IconPrint } from "@/components/icons";
import { baht, parseBaht } from "@/lib/money";
import { promptPayPayload } from "@/lib/promptpay";
import { calcTotals } from "@/lib/totals";
import type { BoardOrder } from "@/server/live";
import { payOrderAction } from "./actions";

export type ShopPay = { vatBp: number; vatIncluded: boolean; serviceBp: number; promptPayId: string | null };
type Method = "CASH" | "PROMPTPAY" | "CARD";
const METHODS: { id: Method; label: string }[] = [
  { id: "CASH", label: "เงินสด" },
  { id: "PROMPTPAY", label: "พร้อมเพย์" },
  { id: "CARD", label: "บัตร" },
];

/** Round the bill up to notes the customer is likely to hand over. */
export function cashShortcuts(total: number): number[] {
  const out = new Set<number>([total]);
  for (const step of [2000, 5000, 10000, 50000, 100000]) {
    const up = Math.ceil(total / step) * step;
    if (up >= total) out.add(up);
  }
  return [...out].sort((a, b) => a - b).slice(0, 4);
}

/**
 * `order` is the snapshot the cashier opened; `latest` is the live copy. If they
 * disagree (a customer added a dish meanwhile, or another device closed the
 * bill) we say so and block payment rather than charge a different amount than
 * the one on screen.
 */
export function CheckoutSheet({ order, latest, shop, onClose, onPaid }: { order: BoardOrder; latest: BoardOrder | null; shop: ShopPay; onClose: () => void; onPaid: () => Promise<void> }) {
  const [method, setMethod] = useState<Method>("CASH");
  const [discountText, setDiscountText] = useState("");
  const [receivedText, setReceivedText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ orderId: string; total: number; change: number } | null>(null);
  const [pending, start] = useTransition();

  const discount = parseBaht(discountText || "0") ?? 0;
  const t = useMemo(
    () => calcTotals({ lines: order.items, discount, serviceBp: shop.serviceBp, vatBp: shop.vatBp, vatIncluded: shop.vatIncluded }),
    [order, discount, shop],
  );
  const received = receivedText === "" ? null : parseBaht(receivedText);
  const short = method === "CASH" && (received === null ? t.total : received) < t.total;
  const change = method === "CASH" && received !== null ? received - t.total : 0;
  const payload = method === "PROMPTPAY" && shop.promptPayId ? promptPayPayload(shop.promptPayId, t.total) : null;
  const title = order.tableName ?? `กลับบ้าน #${order.no}`;
  const sum = (o: BoardOrder) => o.items.reduce((s, i) => s + i.price * i.qty, 0);
  const changed = !done && (latest === null || sum(latest) !== sum(order) || latest.items.length !== order.items.length);

  function confirm() {
    setError(null);
    start(async () => {
      const r = await payOrderAction({
        orderId: order.id,
        method,
        discount: t.discount,
        ...(method === "CASH" ? { received: received ?? t.total } : {}),
      });
      if (!r.ok) { setError(r.error); return; }
      // What the server actually charged - not what this screen predicted.
      setDone({ orderId: r.orderId, total: r.total, change: r.change });
      await onPaid();
    });
  }

  if (done) {
    return (
      <Sheet open onClose={onClose} title="รับเงินแล้ว">
        <div className="py-4 text-center">
          <p className="num display text-5xl">฿{baht(done.total)}</p>
          {done.change > 0 && (
            <p className="mt-4 text-lg">
              เงินทอน <span className="num display text-3xl text-herb">฿{baht(done.change)}</span>
            </p>
          )}
          <p className="mt-3 text-ink-faint">{title} · ปิดบิลเรียบร้อย</p>
        </div>
        <div className="mt-4 flex gap-3">
          <a className="btn btn-lg flex-1" href={`/receipt/${done.orderId}?print=1`} target="_blank" rel="noopener">
            <IconPrint width={20} height={20} /> พิมพ์ใบเสร็จ
          </a>
          <button className="btn btn-ink btn-lg flex-1" onClick={onClose} autoFocus>เสร็จสิ้น</button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      open
      onClose={() => !pending && onClose()}
      title={`คิดเงิน · ${title}`}
      footer={
        <div className="space-y-2">
          {error && <p role="alert" className="font-bold text-chili-deep">{error}</p>}
          <button className="btn btn-chili btn-lg w-full" onClick={confirm} disabled={pending || short || changed}>
            {pending ? "กำลังบันทึก…" : `ยืนยันรับเงิน ฿${baht(t.total)}`}
          </button>
        </div>
      }
    >
      {changed && (
        <p role="alert" className="mb-4 rounded-md border-[1.5px] border-chili bg-chili-wash px-3 py-2 font-bold text-chili-deep">
          {latest === null ? "บิลนี้ถูกปิดหรือยกเลิกไปแล้ว (อาจมีเครื่องอื่นจัดการไว้)" : "บิลนี้มีรายการเปลี่ยนไปหลังเปิดหน้านี้ — ปิดแล้วกดคิดเงินใหม่เพื่อให้ยอดถูกต้อง"}
        </p>
      )}
      {/* the bill, as a receipt would read */}
      <dl className="num space-y-1 text-[.95rem]">
        <Row label="รวมรายการ" value={t.subtotal} />
        {t.discount > 0 && <Row label="ส่วนลด" value={-t.discount} />}
        {t.serviceAmount > 0 && <Row label={`ค่าบริการ ${shop.serviceBp / 100}%`} value={t.serviceAmount} />}
        {shop.vatBp > 0 && <Row label={`VAT ${shop.vatBp / 100}% ${shop.vatIncluded ? "(รวมในราคาแล้ว)" : ""}`} value={t.vatAmount} faint={shop.vatIncluded} />}
      </dl>
      <hr className="rule-dash my-3" />
      <div className="flex items-baseline justify-between">
        <span className="display text-lg">ยอดที่ต้องจ่าย</span>
        <span className="num display text-4xl">฿{baht(t.total)}</span>
      </div>

      <div className="mt-5">
        <label htmlFor="discount" className="label">ส่วนลด (บาท)</label>
        <input id="discount" className="field num" inputMode="decimal" placeholder="0" value={discountText} onChange={(e) => setDiscountText(e.target.value)} aria-invalid={parseBaht(discountText || "0") === null} />
      </div>

      <fieldset className="mt-5">
        <legend className="label">วิธีชำระเงิน</legend>
        <div className="grid grid-cols-3 gap-2">
          {METHODS.map((m) => (
            <label key={m.id} className={`btn btn-lg cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-chili ${method === m.id ? "btn-ink" : ""}`}>
              <input type="radio" name="method" value={m.id} checked={method === m.id} onChange={() => setMethod(m.id)} className="sr-only" />
              {m.label}
            </label>
          ))}
        </div>
      </fieldset>

      {method === "CASH" && (
        <div className="mt-5">
          <label htmlFor="received" className="label">รับเงินมา (บาท)</label>
          <input id="received" className="field num !min-h-14 text-2xl" inputMode="decimal" placeholder={baht(t.total)} value={receivedText} onChange={(e) => setReceivedText(e.target.value)} />
          <div className="mt-2 flex flex-wrap gap-2">
            {cashShortcuts(t.total).map((v) => (
              <button key={v} type="button" className="btn btn-sm num" onClick={() => setReceivedText(String(v / 100))}>
                {v === t.total ? "พอดี" : `฿${baht(v)}`}
              </button>
            ))}
          </div>
          <p className="mt-3 text-lg" aria-live="polite">
            {received === null ? null : change >= 0 ? (
              <>เงินทอน <span className="num display text-3xl text-herb">฿{baht(change)}</span></>
            ) : (
              <span className="font-bold text-chili-deep">ยังขาดอีก ฿{baht(-change)}</span>
            )}
          </p>
        </div>
      )}

      {method === "PROMPTPAY" && (
        <div className="mt-5 text-center">
          {payload ? (
            <>
              <div className="mx-auto w-fit rounded-md border-[1.5px] border-ink bg-white p-3">
                <QrSvg text={payload} label={`QR พร้อมเพย์ ยอด ${baht(t.total)} บาท`} className="h-56 w-56 [&>svg]:h-full [&>svg]:w-full" />
              </div>
              <p className="mt-2 num display text-xl">฿{baht(t.total)}</p>
              <p className="text-sm text-ink-faint">ให้ลูกค้าสแกนจ่าย เมื่อเงินเข้าแล้วกดยืนยัน</p>
            </>
          ) : (
            <p className="rounded-md bg-mustard-wash px-3 py-2 text-sm">ยังไม่ได้ตั้งเลขพร้อมเพย์ที่ “ตั้งค่าร้าน” — รับโอนด้วยวิธีอื่นแล้วกดยืนยันได้เลย</p>
          )}
        </div>
      )}

      {method === "CARD" && <p className="mt-5 rounded-md bg-paper-deep px-3 py-2 text-sm">รูดบัตรที่เครื่อง EDC ให้ครบ ฿{baht(t.total)} แล้วกดยืนยัน</p>}
    </Sheet>
  );
}

function Row({ label, value, faint }: { label: string; value: number; faint?: boolean }) {
  return (
    <div className={`flex justify-between ${faint ? "text-ink-faint" : ""}`}>
      <dt>{label}</dt>
      <dd>{value < 0 ? "−" : ""}{baht(Math.abs(value))}</dd>
    </div>
  );
}
