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
import { SplitPay, remainingOf, type SplitPart } from "@/components/pos/SplitPay";
import { payOrderAction } from "./actions";

export type ShopPay = { serviceBp: number; promptPayId: string | null };
type Method = "CASH" | "PROMPTPAY";
export const METHODS: { id: Method; label: string }[] = [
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


export const NOTES: { v: number; bg: string }[] = [
  { v: 2000, bg: "#4a6b32" },
  { v: 5000, bg: "#3b5f8a" },
  { v: 10000, bg: "#c0392b" },
  { v: 50000, bg: "#6c3f8f" },
  { v: 100000, bg: "#7d6a55" },
];
export const NOTE_BG = { exact: "#5c4f43" };

/** "ทอนเป็น …": which notes/coins to hand back. */
export function ChangeBreakdown({ change }: { change: number }) {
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
  const [split, setSplit] = useState(false); // paying with more than one method / in several goes
  const [parts, setParts] = useState<SplitPart[]>([]);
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
  const short = split ? parts.length === 0 || remainingOf(t.total, parts) !== 0 : method === "CASH" && (received === null ? t.total : received) < t.total;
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
        discount: t.discount,
        ...(split
          ? { payments: parts.map((p) => ({ method: p.method, amount: p.amount, ...(p.method === "CASH" ? { received: p.received } : {}) })) }
          : { method, ...(method === "CASH" ? { received: received ?? t.total } : {}) }),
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
  const notes: { label: string; sub: string; bg: string; add: () => void }[] = [
    { label: "พอดี", sub: "ไม่ต้องทอน", bg: NOTE_BG.exact, add: () => setReceivedText(String(t.total / 100)) },
    ...NOTES.map((n) => ({ label: String(n.v / 100), sub: "แบงก์", bg: n.bg, add: () => setReceivedText(String(((received ?? 0) + n.v) / 100)) })),
  ];
  const recvBaht = received === null ? null : received;
  return (
    <Sheet open page dismissible={!pending} onClose={() => !pending && onClose()} title={`เก็บเงิน · ${title}`}>
      {changed && (
        <p role="alert" className="mx-auto mb-3 max-w-[56rem] rounded-xl border border-chili bg-chili-wash px-3 py-2 font-bold text-chili-deep">
          {latest === null ? "บิลนี้ถูกปิดหรือยกเลิกไปแล้ว (อาจมีเครื่องอื่นจัดการไว้)" : "บิลนี้มีรายการเปลี่ยนไปหลังเปิดหน้านี้ — ปิดแล้วกดคิดเงินใหม่เพื่อให้ยอดถูกต้อง"}
        </p>
      )}
      <div className="mx-auto grid max-w-[56rem] gap-4 lg:grid-cols-[minmax(18.75rem,25rem)_minmax(0,28.75rem)] lg:items-start lg:justify-center lg:gap-5">
        {/* the bill: collapsed under the pay card on a phone, always open beside it on a wide screen */}
        <section aria-label="รายการในบิล" className="card min-w-0 px-4 pb-3 pt-1 max-lg:order-2 lg:order-1">
          <button type="button" className="flex min-h-12 w-full items-center justify-between text-left font-semibold lg:pointer-events-none" aria-expanded={recapOpen} onClick={() => setRecapOpen((o) => !o)}>
            <span>รายการในบิล <span className="num font-medium text-ink-faint">{lineCount} รายการ · #{order.no}</span></span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`text-ink-faint transition-transform lg:hidden ${recapOpen ? "rotate-180" : ""}`}><path d="m6 9 6 6 6-6" /></svg>
          </button>
          <div className={recapOpen ? "" : "max-lg:hidden"}>
            <ul className="divide-y divide-line">
              {order.items.map((i) => (
                <li key={i.id} className="flex items-baseline gap-3 py-2.5 text-sm">
                  <span className="num w-7 shrink-0 text-ink-faint">{i.qty}×</span>
                  <span className="min-w-0 flex-1 break-words leading-[1.5]">{i.name}</span>
                  <span className="num shrink-0">฿{baht(i.price * i.qty)}</span>
                </li>
              ))}
            </ul>
            <dl className="num mt-2 space-y-1 border-t border-line pt-2 text-sm text-ink-soft">
              <div className="flex justify-between"><dt>รวมรายการ</dt><dd>฿{baht(t.subtotal)}</dd></div>
              {t.discount > 0 && <div className="flex justify-between"><dt>ส่วนลด</dt><dd>−฿{baht(t.discount)}</dd></div>}
              {t.serviceAmount > 0 && <div className="flex justify-between"><dt>ค่าบริการ {shop.serviceBp / 100}%</dt><dd>฿{baht(t.serviceAmount)}</dd></div>}
            </dl>
            <button type="button" className="btn btn-sm btn-quiet mt-1 !px-1 !text-accent-deep" aria-expanded={discountOpen} onClick={() => { setDiscountOpen((o) => !o); setFocused(discountOpen ? "received" : "discount"); }}>
              {discountOpen ? "ซ่อนส่วนลด" : t.discount > 0 ? "แก้ส่วนลด" : "ใส่ส่วนลด"}
            </button>
            {typedDiscount > t.subtotal && <p role="alert" className="mt-1 text-sm font-semibold text-chili-deep">ส่วนลดเกินยอดรายการ ระบบหักให้สูงสุด ฿{baht(t.subtotal)}</p>}
            {discountOpen && (
              <div className="mt-1 flex items-center justify-end rounded-xl bg-paper-deep p-1.5">
                <label className="flex items-center gap-2 text-sm" htmlFor="discount">
                  ส่วนลด (บาท)
                  <input id="discount" className={`field num !min-h-11 !w-28 text-right${activeRing("discount")}`} inputMode="none" onFocus={() => setFocused("discount")} placeholder="0" value={discountText} onChange={(e) => setDiscountText(e.target.value)} aria-invalid={parseBaht(discountText || "0") === null} />
                </label>
              </div>
            )}
          </div>
        </section>

        {/* pay */}
        <section aria-label="ชำระเงิน" className="card flex min-w-0 flex-col gap-2.5 p-4 max-lg:order-1 lg:order-2">
          <div className="text-center">
            <span className="text-sm text-ink-soft">ยอดที่ต้องชำระ</span>
            <b className="num block text-[2.75rem] font-semibold leading-[1.15]">฿{baht(t.total)}</b>
          </div>
          {t.total === 0 && <p role="alert" className="text-center text-sm font-semibold text-chili-deep">ยอดสุทธิ ฿0 — เท่ากับไม่คิดเงิน ตรวจให้แน่ใจก่อนกดยืนยัน</p>}
          {!split && (
            <div className="seg !flex w-full" role="group" aria-label="วิธีชำระ">
              {METHODS.map((m) => (
                <button key={m.id} type="button" aria-pressed={method === m.id} className="h-11 flex-1 justify-center" onClick={() => setMethod(m.id)}>{m.label}</button>
              ))}
            </div>
          )}
          {t.total > 0 && (
            <button type="button" className="btn btn-sm btn-quiet self-center !text-accent-deep" aria-pressed={split} onClick={() => { setSplit((s) => !s); setParts([]); }}>
              {split ? "← จ่ายวิธีเดียว" : "แบ่งจ่าย / หารบิล"}
            </button>
          )}

          {split && <SplitPay total={t.total} parts={parts} onChange={setParts} />}

          {!split && method === "CASH" && (
            <>
              <div role="group" aria-label="รับเป็นแบงก์" className="grid grid-cols-3 gap-2">
                {notes.map((n) => (
                  <button key={n.label} type="button" className="num flex h-[3.25rem] flex-col items-center justify-center rounded-xl text-base font-bold leading-[1.2] text-white" style={{ background: n.bg }} onClick={n.add} aria-label={n.label === "พอดี" ? "รับพอดี" : `เพิ่ม ${n.label} บาท`}>
                    {n.label}<small className="text-[0.6875rem] font-medium opacity-85">{n.sub}</small>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-paper px-3.5 py-1.5">
                <label htmlFor="received" className="text-sm text-ink-soft">รับมา</label>
                <input id="received" className={`field num !min-h-11 !flex-1 !border-0 !bg-transparent text-right text-[1.625rem] font-semibold placeholder:text-base placeholder:font-normal placeholder:text-ink-faint${activeRing("received")}`} inputMode="none" onFocus={() => setFocused("received")} placeholder="ไม่กรอก = รับพอดี" value={receivedText} onChange={(e) => setReceivedText(e.target.value)} />
                <button type="button" className="min-h-11 px-1.5 text-[0.8125rem] font-semibold text-accent-deep" onClick={() => setReceivedText("")}>ล้าง</button>
              </div>
              <div className="[&_button]:!min-h-11 [&_button]:!rounded-xl [&_button]:!border-0 [&_button]:!bg-paper [&_.grid]:!gap-2 [&_.grid]:!mt-0"><Keypad value={target === "discount" ? discountText : receivedText} onChange={target === "discount" ? setDiscountText : setReceivedText} allowDot={target === "discount"} /></div>
              <div aria-live="polite" className="px-1">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-ink-soft">{change >= 0 ? "เงินทอน" : "ยังขาดอีก"}</span>
                  <b className={`num text-[1.375rem] font-semibold ${recvBaht !== null && change < 0 ? "text-chili-deep" : change > 0 ? "text-herb" : ""}`}>฿{baht(recvBaht === null ? 0 : Math.abs(change))}</b>
                </div>
                {recvBaht !== null && change > 0 && <ChangeBreakdown change={change} />}
              </div>
            </>
          )}

          {!split && method === "PROMPTPAY" && (
            <div className="py-1.5 text-center">
              {payload ? (
                <>
                  <div className="mx-auto w-fit rounded-2xl bg-white p-3.5 shadow-[0_0_0_1px_var(--color-line)]">
                    <QrSvg text={payload} label={`QR พร้อมเพย์ ยอด ${baht(t.total)} บาท`} className="h-56 w-56 [&>svg]:h-full [&>svg]:w-full" />
                  </div>
                  <p className="mt-2 text-sm text-ink-soft">ให้ลูกค้าสแกนจ่าย <b className="num text-ink">฿{baht(t.total)}</b><br />เข้าบัญชีพร้อมเพย์ของร้าน</p>
                </>
              ) : (
                <p className="rounded-xl bg-mustard-wash px-3 py-2 text-sm">ยังไม่ได้ตั้งเลขพร้อมเพย์ที่ “ตั้งค่าร้าน” — รับโอนด้วยวิธีอื่นแล้วกดยืนยันได้เลย</p>
              )}
            </div>
          )}

          {error && <p role="alert" className="font-bold text-chili-deep">{error}</p>}
          <button className="btn btn-brand btn-lg !min-h-[3.75rem] w-full" onClick={confirm} disabled={pending || short || changed}>
            {pending ? "กำลังบันทึก…" : !split && method === "PROMPTPAY" ? "ได้รับเงินแล้ว" : `ยืนยันรับเงิน ฿${baht(t.total)}`}
          </button>
        </section>
      </div>
    </Sheet>
  );
}
