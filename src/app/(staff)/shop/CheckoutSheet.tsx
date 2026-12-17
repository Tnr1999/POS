"use client";

import { useMemo, useState, useTransition } from "react";
import { Keypad } from "@/components/Keypad";
import { QrSvg } from "@/components/QrSvg";
import { Sheet } from "@/components/Sheet";
import { IconPrint } from "@/components/icons";
import { baht, parseBaht } from "@/lib/money";
import { promptPayPayload } from "@/lib/promptpay";
import { calcTotals } from "@/lib/totals";
import type { BoardOrder } from "@/server/live";
import { payOrderAction } from "./actions";

export type ShopPay = { serviceBp: number; promptPayId: string | null };
type Method = "CASH" | "PROMPTPAY";
const METHODS: { id: Method; label: string }[] = [
  { id: "CASH", label: "เงินสด" },
  { id: "PROMPTPAY", label: "พร้อมเพย์" },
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
  const [discountOpen, setDiscountOpen] = useState(false);
  // The on-screen keypad types into whichever of the two amount fields was touched last (received by default).
  const [focused, setFocused] = useState<"received" | "discount">("received");
  const target = discountOpen ? focused : "received";
  const activeRing = (f: "received" | "discount") => (discountOpen && target === f ? " !border-brand ring-2 ring-brand/40" : "");

  const typedDiscount = parseBaht(discountText || "0") ?? 0;
  const discount = typedDiscount;
  const t = useMemo(
    () => calcTotals({ lines: order.items, discount, serviceBp: shop.serviceBp }),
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
          <button className="btn btn-brand btn-lg flex-1" onClick={onClose} autoFocus>เสร็จสิ้น</button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      open
      onClose={() => !pending && onClose()}
      title={`คิดเงิน · ${title}`}
      wide={method === "CASH"}
      footer={
        <div className="space-y-2 md:mx-auto md:max-w-[35rem]">
          {error && <p role="alert" className="font-bold text-chili-deep">{error}</p>}
          <div className="flex items-stretch gap-3">
            {method === "CASH" && <p className="flex min-w-[6.5rem] max-w-[8rem] flex-col justify-center leading-tight" aria-live="polite">
              {received === null ? (
                <span className="text-sm text-ink-soft">ไม่กรอก = รับพอดี</span>
              ) : change >= 0 ? (
                <><span className="text-sm text-ink-soft">เงินทอน</span> <span className="num display text-2xl text-herb">฿{baht(change)}</span></>
              ) : (
                <span className="font-bold text-chili-deep">ยังขาดอีก ฿{baht(-change)}</span>
              )}
            </p>}
          <button className="btn btn-brand btn-lg min-w-0 flex-1 short:!min-h-11" onClick={confirm} disabled={pending || short || changed}>
            {pending ? "กำลังบันทึก…" : `ยืนยันรับเงิน ฿${baht(t.total)}`}
          </button>
          </div>
        </div>
      }
    >
      <div className="short:grid short:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] short:grid-rows-[auto_1fr] short:items-start short:gap-x-4">
      <div>
      {changed && (
        <p role="alert" className="mb-3 rounded-md border border-chili bg-chili-wash px-3 py-2 font-bold text-chili-deep">
          {latest === null ? "บิลนี้ถูกปิดหรือยกเลิกไปแล้ว (อาจมีเครื่องอื่นจัดการไว้)" : "บิลนี้มีรายการเปลี่ยนไปหลังเปิดหน้านี้ — ปิดแล้วกดคิดเงินใหม่เพื่อให้ยอดถูกต้อง"}
        </p>
      )}
      <div className="flex items-center justify-between gap-3 md:block md:text-center">
        <div>
          <p className="text-sm font-semibold text-ink-faint">ยอดที่ต้องจ่าย</p>
          <p className="num display text-4xl font-bold leading-none md:text-[64px] short:md:!text-4xl">฿{baht(t.total)}</p>
        </div>
        <div className="text-right md:mt-3 md:text-center">
          <button type="button" className="btn btn-sm btn-quiet" aria-expanded={discountOpen} onClick={() => { setDiscountOpen((o) => !o); setFocused(discountOpen ? "received" : "discount"); }}>
            {discountOpen ? "ซ่อนส่วนลด" : t.discount > 0 ? "แก้ส่วนลด" : "ใส่ส่วนลด"}
          </button>
        </div>
      </div>
      {(t.discount > 0 || t.serviceAmount > 0) && (
        <p className={`num mt-1 text-center text-sm text-ink-soft ${discountOpen ? "max-md:hidden" : ""}`}>
          รายการ ฿{baht(t.subtotal)}{t.discount > 0 && <> · ลด ฿{baht(t.discount)}</>}{t.serviceAmount > 0 && <> · ค่าบริการ {shop.serviceBp / 100}% ฿{baht(t.serviceAmount)}</>}
        </p>
      )}
      {typedDiscount > t.subtotal && <p role="alert" className="mt-1 text-center text-sm font-semibold text-chili-deep">ส่วนลดเกินยอดรายการ ระบบหักให้สูงสุด ฿{baht(t.subtotal)}</p>}
      {t.total === 0 && <p role="alert" className="mt-1 text-center text-sm font-semibold text-chili-deep">ยอดสุทธิ ฿0 — เท่ากับไม่คิดเงิน ตรวจให้แน่ใจก่อนกดยืนยัน</p>}
      {discountOpen && (
        <div className="mt-1 flex items-center justify-center rounded-xl bg-paper-deep p-1.5">
          <label className="flex items-center gap-2 text-sm" htmlFor="discount">
            ส่วนลด (บาท)
            <input id="discount" className={`field num !min-h-11 !w-28 text-right${activeRing("discount")}`} inputMode="none" onFocus={() => setFocused("discount")} placeholder="0" value={discountText} onChange={(e) => setDiscountText(e.target.value)} aria-invalid={parseBaht(discountText || "0") === null} />
          </label>
        </div>
      )}

      <fieldset className="mt-1.5 md:mt-5 short:!mt-2">
        <legend className="label max-md:sr-only short:sr-only">วิธีชำระเงิน</legend>
        <div className="grid grid-cols-2 gap-2">
          {METHODS.map((m) => (
            <label key={m.id} className={`btn !min-h-11 cursor-pointer text-center md:!min-h-14 short:!min-h-11 has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-[var(--color-focus)] ${method === m.id ? "btn-brand" : ""}`}>
              <input type="radio" name="method" value={m.id} checked={method === m.id} onChange={() => setMethod(m.id)} className="sr-only" />
              {m.label}
            </label>
          ))}
        </div>
      </fieldset>
      </div>

      {method === "CASH" && (
        <div className="mt-2 md:mt-5 md:grid md:grid-cols-[1fr_20rem] md:items-start md:gap-6 short:!contents">
          <div>
            <label htmlFor="received" className="label max-md:sr-only short:sr-only">รับเงินมา (บาท)</label>
            <input id="received" className={`field num !min-h-11 text-right text-3xl font-bold placeholder:font-normal placeholder:text-ink-faint/50 md:!min-h-14 short:!min-h-10 short:!text-2xl${activeRing("received")}`} inputMode="none" onFocus={() => setFocused("received")} placeholder="รับมาเท่าไร" value={receivedText} onChange={(e) => setReceivedText(e.target.value)} />
            <div className={`mt-2 grid grid-cols-4 gap-2 short:hidden ${discountOpen ? "max-md:hidden" : ""}`}>
              {cashShortcuts(t.total).slice(0, 4).map((v) => (
                <button key={v} type="button" className="btn num !min-h-11 font-semibold" onClick={() => setReceivedText(String(v / 100))}>{v === t.total ? "พอดี" : `฿${baht(v)}`}</button>
              ))}
            </div>
          </div>
          <Keypad value={target === "discount" ? discountText : receivedText} onChange={target === "discount" ? setDiscountText : setReceivedText} allowDot={target === "discount"} />
        </div>
      )}

      {method === "PROMPTPAY" && (
        <div className="mt-5 text-center short:!mt-0 short:col-start-2 short:row-span-2 short:row-start-1">
          {payload ? (
            <>
              <div className="mx-auto w-fit rounded-lg border border-line bg-white p-3 short:p-2">
                <QrSvg text={payload} label={`QR พร้อมเพย์ ยอด ${baht(t.total)} บาท`} className="h-56 w-56 short:h-40 short:w-40 [&>svg]:h-full [&>svg]:w-full" />
              </div>
              <p className="mt-2 num display text-xl">฿{baht(t.total)}</p>
              <p className="text-sm text-ink-faint">ให้ลูกค้าสแกนจ่าย เมื่อเงินเข้าแล้วกดยืนยัน</p>
            </>
          ) : (
            <p className="rounded-md bg-mustard-wash px-3 py-2 text-sm">ยังไม่ได้ตั้งเลขพร้อมเพย์ที่ “ตั้งค่าร้าน” — รับโอนด้วยวิธีอื่นแล้วกดยืนยันได้เลย</p>
          )}
        </div>
      )}

      </div>
    </Sheet>
  );
}
