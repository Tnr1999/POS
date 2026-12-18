"use client";

import { useMemo, useState, useTransition } from "react";
import { Keypad } from "@/components/Keypad";
import { QrSvg } from "@/components/QrSvg";
import { Sheet } from "@/components/Sheet";
import { IconPrint } from "@/components/icons";
import { baht, parseBaht } from "@/lib/money";
import { promptPayPayload } from "@/lib/promptpay";
import { calcTotals } from "@/lib/totals";
import { changeBreakdown } from "@/lib/cash";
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


const NOTES: { v: number; cls: string }[] = [
  { v: 2000, cls: "!bg-[#e3f1e4] !text-[#1f5a2a] !border-[#9ccaa1]" },
  { v: 5000, cls: "!bg-[#e0f0fa] !text-[#175a80] !border-[#97c7e3]" },
  { v: 10000, cls: "!bg-[#fbe3e0] !text-[#8a2a22] !border-[#e0a49d]" },
  { v: 50000, cls: "!bg-[#f1e4f7] !text-[#5e2a7a] !border-[#c9a5dc]" },
  { v: 100000, cls: "!bg-[#efe8d4] !text-[#6b5516] !border-[#d1c28f]" },
];

/** "ทอนเป็น …": which notes/coins to hand back. */
function ChangeBreakdown({ change }: { change: number }) {
  const { parts, rest } = changeBreakdown(change);
  if (parts.length === 0 && rest === 0) return null;
  return (
    <p className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-sm text-ink-soft">
      <span>ทอนเป็น</span>
      {parts.map((p) => (
        <span key={p.value} className="num rounded-full border border-line bg-paper-deep px-2.5 py-0.5 font-semibold text-ink">฿{p.value} × {p.count}</span>
      ))}
      {rest > 0 && <span className="num rounded-full border border-line bg-paper-deep px-2.5 py-0.5 font-semibold text-ink">{rest} สตางค์</span>}
    </p>
  );
}

/**
 * `order` is the snapshot the cashier opened; `latest` is the live copy. If they
 * disagree (a customer added a dish meanwhile, or another device closed the
 * bill) we say so and block payment rather than charge a different amount than
 * the one on screen.
 */
export function CheckoutSheet({ order, latest, shop, onClose, onPaid, doneLabel = "เสร็จสิ้น" }: { order: BoardOrder; latest: BoardOrder | null; shop: ShopPay; onClose: () => void; onPaid: () => Promise<void>; doneLabel?: string }) {
  const [method, setMethod] = useState<Method>("CASH");
  const [discountText, setDiscountText] = useState("");
  const [receivedText, setReceivedText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ orderId: string; total: number; change: number } | null>(null);
  const [pending, start] = useTransition();
  const [discountOpen, setDiscountOpen] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);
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
      <Sheet open onClose={onClose} title="รับเงินแล้ว" page>
        <div className="mx-auto max-w-md py-10 text-center">
          <p className="num display text-5xl">฿{baht(done.total)}</p>
          {done.change > 0 && (
            <div className="mt-4">
              <p className="text-lg">
                เงินทอน <span className="num display text-3xl text-herb">฿{baht(done.change)}</span>
              </p>
              <ChangeBreakdown change={done.change} />
            </div>
          )}
          <p className="mt-3 text-ink-faint">{title} · ปิดบิลเรียบร้อย</p>
        </div>
        <div className="mx-auto mt-4 flex max-w-md gap-3">
          <a className="btn btn-lg flex-1" href={`/receipt/${done.orderId}?print=1`} target="_blank" rel="noopener">
            <IconPrint width={20} height={20} /> พิมพ์ใบเสร็จ
          </a>
          <button className="btn btn-brand btn-lg flex-1" onClick={onClose} autoFocus>{doneLabel}</button>
        </div>
      </Sheet>
    );
  }

  const lineCount = order.items.reduce((n, i) => n + i.qty, 0);
  return (
    <Sheet
      open
      page
      onClose={() => !pending && onClose()}
      title={`คิดเงิน · ${title}`}
      footer={
        <div className="space-y-2 lg:ml-auto lg:max-w-[28rem]">
          {error && <p role="alert" className="font-bold text-chili-deep">{error}</p>}
          <div className="flex items-stretch gap-3">
            {method === "CASH" && (
              <p className="hidden min-w-[6.5rem] max-w-[9rem] flex-col justify-center leading-tight tight:flex" aria-live="polite">
                {received === null ? (
                  <span className="text-sm text-ink-soft">ไม่กรอก = รับพอดี</span>
                ) : change >= 0 ? (
                  <><span className="text-sm text-ink-soft">เงินทอน</span><span className="num display text-2xl text-herb">฿{baht(change)}</span></>
                ) : (
                  <span className="font-bold text-chili-deep">ขาดอีก ฿{baht(-change)}</span>
                )}
              </p>
            )}
            <button className="btn btn-brand btn-lg min-w-0 flex-1 short:!min-h-11 tight:!min-h-12" onClick={confirm} disabled={pending || short || changed}>
              {pending ? "กำลังบันทึก…" : `ยืนยันรับเงิน ฿${baht(t.total)}`}
            </button>
          </div>
        </div>
      }
    >
      {changed && (
        <p role="alert" className="mb-3 rounded-md border border-chili bg-chili-wash px-3 py-2 font-bold text-chili-deep">
          {latest === null ? "บิลนี้ถูกปิดหรือยกเลิกไปแล้ว (อาจมีเครื่องอื่นจัดการไว้)" : "บิลนี้มีรายการเปลี่ยนไปหลังเปิดหน้านี้ — ปิดแล้วกดคิดเงินใหม่เพื่อให้ยอดถูกต้อง"}
        </p>
      )}
      <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:gap-8 short:max-lg:grid-cols-2 short:max-lg:gap-x-4 short:max-lg:gap-y-1.5">
        {/* recap */}
        <section aria-label="รายการในบิล" className="min-w-0 lg:border-r lg:border-line lg:pr-8 short:max-lg:row-start-1">
          <div className="flex items-center justify-between gap-3 max-lg:hidden">
            <h3 className="text-lg tight:text-base">{title} · บิล #{order.no}</h3>
            <button type="button" className="btn btn-sm btn-quiet lg:!hidden" aria-expanded={recapOpen} onClick={() => setRecapOpen((o) => !o)}>
              {recapOpen ? "ซ่อนรายการ" : `ดูรายการ (${lineCount})`}
            </button>
          </div>
          <ul className={`mt-2 divide-y divide-line ${recapOpen ? "" : "max-lg:hidden"}`}>
            {order.items.map((i) => (
              <li key={i.id} className="flex items-baseline gap-3 py-2">
                <span className="num w-8 shrink-0 text-ink-faint">{i.qty}×</span>
                <span className="min-w-0 flex-1 break-words">{i.name}</span>
                <span className="num shrink-0 font-semibold">฿{baht(i.price * i.qty)}</span>
              </li>
            ))}
          </ul>
          <dl className={`num mt-2 space-y-1 border-t border-line pt-2 text-sm text-ink-soft ${t.discount > 0 || t.serviceAmount > 0 ? "" : "max-lg:hidden"}`}>
            <div className="flex justify-between"><dt>รายการ</dt><dd>฿{baht(t.subtotal)}</dd></div>
            {t.discount > 0 && <div className="flex justify-between"><dt>ส่วนลด</dt><dd>−฿{baht(t.discount)}</dd></div>}
            {t.serviceAmount > 0 && <div className="flex justify-between"><dt>ค่าบริการ {shop.serviceBp / 100}%</dt><dd>฿{baht(t.serviceAmount)}</dd></div>}
          </dl>
          <div className="mt-2 flex items-baseline justify-between border-t border-line pt-2 short:mt-0 short:pt-1">
            <span className="font-semibold">ยอดที่ต้องจ่าย</span>
            <span className="num display text-4xl font-bold leading-none tight:text-3xl short:text-2xl">฿{baht(t.total)}</span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 tight:mt-1 short:mt-0">
            <button type="button" className="btn btn-sm btn-quiet lg:!hidden" aria-expanded={recapOpen} onClick={() => setRecapOpen((o) => !o)}>{recapOpen ? "ซ่อนรายการ" : `ดูรายการ (${lineCount})`}</button>
            <button type="button" className="btn btn-sm btn-quiet ml-auto" aria-expanded={discountOpen} onClick={() => { setDiscountOpen((o) => !o); setFocused(discountOpen ? "received" : "discount"); }}>
              {discountOpen ? "ซ่อนส่วนลด" : t.discount > 0 ? "แก้ส่วนลด" : "ใส่ส่วนลด"}
            </button>
          </div>
          {typedDiscount > t.subtotal && <p role="alert" className="mt-1 text-sm font-semibold text-chili-deep">ส่วนลดเกินยอดรายการ ระบบหักให้สูงสุด ฿{baht(t.subtotal)}</p>}
          {t.total === 0 && <p role="alert" className="mt-1 text-sm font-semibold text-chili-deep">ยอดสุทธิ ฿0 — เท่ากับไม่คิดเงิน ตรวจให้แน่ใจก่อนกดยืนยัน</p>}
          {discountOpen && (
            <div className="mt-1 flex items-center justify-end rounded-xl bg-paper-deep p-1.5 tight:p-0.5">
              <label className="flex items-center gap-2 text-sm" htmlFor="discount">
                ส่วนลด (บาท)
                <input id="discount" className={`field num !min-h-11 !w-28 text-right${activeRing("discount")}`} inputMode="none" onFocus={() => setFocused("discount")} placeholder="0" value={discountText} onChange={(e) => setDiscountText(e.target.value)} aria-invalid={parseBaht(discountText || "0") === null} />
              </label>
            </div>
          )}
        </section>

        {/* pay */}
        <section aria-label="ชำระเงิน" className="min-w-0 short:max-lg:contents">
          <fieldset>
            <legend className="label sr-only">วิธีชำระเงิน</legend>
            <div className="grid grid-cols-2 gap-2">
              {METHODS.map((m) => (
                <label key={m.id} className={`btn !min-h-12 tight:!min-h-11 short:!min-h-10 cursor-pointer text-center has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-[var(--color-focus)] ${method === m.id ? "btn-brand" : ""}`}>
                  <input type="radio" name="method" value={m.id} checked={method === m.id} onChange={() => setMethod(m.id)} className="sr-only" />
                  {m.label}
                </label>
              ))}
            </div>
          </fieldset>

          {method === "CASH" && (
            <div className="mt-3 space-y-3 tight:mt-1.5 tight:space-y-1.5 short:max-lg:contents">
              <div className="short:max-lg:row-start-3">
                <label htmlFor="received" className="label short:max-lg:sr-only">รับเงินมา (บาท)</label>
                <input id="received" className={`field num !min-h-14 text-right text-3xl font-bold tight:!min-h-11 short:!min-h-10 tight:text-2xl placeholder:font-normal placeholder:text-ink-faint/50${activeRing("received")}`} inputMode="none" onFocus={() => setFocused("received")} placeholder="ไม่กรอก = รับพอดี" value={receivedText} onChange={(e) => setReceivedText(e.target.value)} />
              </div>
              <div role="group" aria-label="รับเป็นแบงก์" className={`grid grid-cols-5 gap-1.5 short:max-lg:row-start-4 ${discountOpen ? "tight:hidden" : ""}`}>
                {NOTES.map((n) => (
                  <button key={n.v} type="button" className={`num btn !min-h-12 !px-0 border font-bold tight:!min-h-10 ${n.cls}`} onClick={() => setReceivedText(String(((received ?? 0) + n.v) / 100))} aria-label={`เพิ่ม ${n.v / 100} บาท`}>
                    {n.v / 100}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-[1fr_auto] gap-2 tight:hidden">
                <div className="grid grid-cols-3 gap-2">
                  {cashShortcuts(t.total).slice(0, 3).map((v) => (
                    <button key={v} type="button" className="btn num !min-h-11 font-semibold" onClick={() => setReceivedText(String(v / 100))}>{v === t.total ? "พอดี" : `฿${baht(v)}`}</button>
                  ))}
                </div>
                <button type="button" className="btn btn-quiet !min-h-11" onClick={() => setReceivedText("")}>ล้าง</button>
              </div>
              <div className="short:max-lg:col-start-2 short:max-lg:row-span-4 short:max-lg:row-start-1 tight:[&_button]:!min-h-10 tight:[&_button]:!text-xl tight:[&_.grid]:gap-1"><Keypad value={target === "discount" ? discountText : receivedText} onChange={target === "discount" ? setDiscountText : setReceivedText} allowDot={target === "discount"} /></div>
              <div aria-live="polite" className="rounded-xl bg-paper-deep px-4 py-3 text-center tight:hidden">
                {received === null ? (
                  <span className="text-ink-soft">ไม่กรอก = รับพอดี</span>
                ) : change >= 0 ? (
                  <>
                    <span className="text-ink-soft">เงินทอน </span>
                    <span className="num display text-3xl text-herb">฿{baht(change)}</span>
                    <ChangeBreakdown change={change} />
                  </>
                ) : (
                  <span className="font-bold text-chili-deep">ยังขาดอีก ฿{baht(-change)}</span>
                )}
              </div>
            </div>
          )}

          {method === "PROMPTPAY" && (
            <div className="mt-5 text-center">
              {payload ? (
                <>
                  <div className="mx-auto w-fit rounded-lg border border-line bg-white p-3">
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
        </section>
      </div>
    </Sheet>
  );
}
