"use client";

import { ShopSlip } from "./ShopSlip";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { QrSvg } from "@/components/QrSvg";
import { Sheet } from "@/components/Sheet";
import { IconCheck, IconList, IconPrint, IconQr, IconTable } from "@/components/icons";
import { baht, parseBaht } from "@/lib/money";
import { MAX_CASH_RECEIVED } from "@/lib/cashLimit";
import { promptPayPayload } from "@/lib/promptpay";
import { calcTotals } from "@/lib/totals";
import type { BoardOrder } from "@/server/live";
import { remainingOf, type SplitPart } from "@/components/pos/SplitPay";
import { PayIconCash, PayIconClose, PayIconPencil, PayIconPlus, PayIconSplit, PayKeys, PayNotes, SplitParts, addSplitPart, keep, typeKey } from "../event/[id]/BoothPay";
import { payOrderAction } from "./actions";

export type ShopPay = { serviceBp: number; promptPayId: string | null };
type Method = "CASH" | "PROMPTPAY";
type Done = { orderId: string; total: number; change?: number; /** another device had already closed this bill: what we chose here was not used */ already?: boolean; paid: { method: Method; amount: number }[] };

const EDGE = "shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)]";

/**
 * The restaurant's own checkout (the booth has its own). `order` is the snapshot the cashier opened; `latest` is the
 * live copy. If they disagree (a customer added a dish meanwhile, or another device closed the bill) we say so and
 * block payment rather than charge a different amount than the one on screen.
 */
export function CheckoutSheet({ order: opened, latest, shop, onClose, onPaid, doneLabel = "เสร็จสิ้น" }: { order: BoardOrder; latest: BoardOrder | null; shop: ShopPay; onClose: () => void; onPaid: () => Promise<void>; doneLabel?: string }) {
  // The bill changed while this sheet was open (a customer added a dish): show the new bill here, keep what was typed and any split parts.
  const sumOf = (o: BoardOrder) => o.items.reduce((s, i) => s + i.price * i.qty, 0);
  const moved = latest !== null && (sumOf(latest) !== sumOf(opened) || latest.items.length !== opened.items.length);
  const [wasDone, setWasDone] = useState(false);
  const order = moved && !wasDone ? latest : opened;
  const [method, setMethod] = useState<Method>("CASH");
  const [discountText, setDiscountText] = useState("");
  const [receivedText, setReceivedText] = useState("");
  const [splitText, setSplitText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const doneAt = useRef(0); // a held Enter that confirmed must not also press the button on the next screen
  const [pending, start] = useTransition();
  const [discountOpen, setDiscountOpen] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);
  const [split, setSplit] = useState(false);
  const [parts, setParts] = useState<SplitPart[]>([]);
  const [focused, setFocused] = useState<"received" | "discount">("received");
  const [flt, setFlt] = useState<{ id: number; v: number; c: string } | null>(null);
  const floatSeq = useRef(0);
  const busy = useRef(false);
  const wide = useSyncExternalStore((cb) => { const m = window.matchMedia("(min-width: 1024px)"); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); }, () => window.matchMedia("(min-width: 1024px)").matches, () => false);
  const target: "received" | "discount" | "split" = discountOpen && focused === "discount" ? "discount" : split ? "split" : "received";
  useEffect(() => { document.getElementById(target === "discount" ? "discount" : target === "split" ? "split-amount" : method === "CASH" ? "received" : "x")?.focus({ preventScroll: true }); }, [target, method, discountOpen, parts.length]);

  const badDiscount = discountText !== "" && parseBaht(discountText) === null;
  const typedDiscount = parseBaht(discountText || "0") ?? 0;
  const subtotal = useMemo(() => order.items.reduce((s, i) => s + i.price * i.qty, 0), [order]);
  const discount = Math.min(typedDiscount, subtotal);
  const t = useMemo(() => calcTotals({ lines: order.items, discount, serviceBp: shop.serviceBp }), [order, discount, shop]);
  const received = receivedText === "" ? null : parseBaht(receivedText);
  const badReceived = !split && method === "CASH" && receivedText !== "" && parseBaht(receivedText) === null;
  const tooMuch = split ? parts.some((p) => p.method === "CASH" && p.received > MAX_CASH_RECEIVED) : method === "CASH" && (received ?? 0) > MAX_CASH_RECEIVED;
  const [tried, setTried] = useState(false); // an earlier press got no answer: the bill may already be closed by us
  const gone = latest === null;
  const changed = !done && !(tried && gone) && gone;
  const left = remainingOf(t.total, parts);
  const short = changed || badReceived || badDiscount || tooMuch || (split ? (parts.length === 0 && t.total > 0) || left !== 0 : method === "CASH" && (received === null ? t.total : received) < t.total);
  const change = method === "CASH" && received !== null ? received - t.total : 0;
  const cashShort = !split && method === "CASH" && received !== null && change < 0;
  const payload = method === "PROMPTPAY" && shop.promptPayId ? promptPayPayload(shop.promptPayId, t.total) : null;
  const title = order.tableName ?? `กลับบ้าน #${order.no}`;
  const canGo = !pending && !short && !(split && left > 0);
  const splitTyped = splitText === "" ? null : parseBaht(splitText);
  const splitBad = splitText !== "" && splitTyped === null;
  const used = new Set(parts.map((x) => x.method));
  const lineCount = order.items.reduce((n, i) => n + i.qty, 0);

  const askClose = () => { if (split && parts.length > 0 && !window.confirm("ยกเลิกยอดที่รับไว้แล้วในโหมดแบ่งจ่าย?")) return; onClose(); };

  function confirm() {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    start(async () => {
      try {
        const r = await payOrderAction({
          orderId: order.id,
          discount: t.discount,
          expectedTotal: t.total,
          ...(split && t.total > 0 // a bill discounted to ฿0 has nothing to split
            ? { payments: parts.map((p) => ({ method: p.method, amount: p.amount, ...(p.method === "CASH" ? { received: p.received } : {}) })) }
            : { method, ...(method === "CASH" ? { received: received ?? t.total } : {}) }),
        });
        if (!r.ok) { setError(r.error); return; }
        // What the server actually charged - not what this screen predicted.
        const paid: Done["paid"] = [];
        for (const p of split && t.total > 0 ? parts : [{ method, amount: r.total }]) {
          const hit = paid.find((x) => x.method === p.method);
          if (hit) hit.amount += p.amount; else paid.push({ method: p.method, amount: p.amount });
        }
        doneAt.current = Date.now();
        setWasDone(true);
        setDone({ orderId: r.orderId, total: r.total, paid, ...(r.change > 0 ? { change: r.change } : {}), ...(r.alreadyPaid && !tried ? { already: true } : {}) });
        await onPaid();
      } catch {
        setTried(true);
        // the connection dropped: say so here instead of the whole page failing. Paying again is safe: a bill that did close is not charged twice.
        setError("เชื่อมต่อไม่ได้ ยังไม่รู้ว่าบิลปิดแล้วหรือยัง กดยืนยันอีกครั้งได้ (ถ้าปิดไปแล้วระบบจะไม่คิดซ้ำ)");
      } finally { busy.current = false; }
    });
  }

  // Enter confirms; a held / repeated Enter or one carried over from the previous screen does nothing
  const openedAt = useRef(0);
  useEffect(() => { openedAt.current = Date.now(); }, []);
  useEffect(() => {
    if (done) return;
    const h = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat || e.isComposing || Date.now() - openedAt.current < 350) return;
      if ((e.target as HTMLElement | null)?.closest("button,a")) return;
      e.preventDefault();
      if (canGo) confirm();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  if (done) {
    return (
      <Sheet open onClose={onClose} title="ปิดบิลเรียบร้อย" page bare>
        <div className={`flex h-full min-h-0 flex-col items-center justify-center gap-3 overflow-y-auto px-4 py-8 text-center ${done.paid.some((p) => p.method === "PROMPTPAY") && !done.already ? "max-lg:pb-48" : ""} lg:h-auto lg:justify-start lg:pb-8 lg:pt-[22vh]`}>
          <span className="check-pop grid h-[4.5rem] w-[4.5rem] place-items-center rounded-full bg-herb-wash text-herb"><IconCheck width={32} height={32} aria-hidden="true" /></span>
          <p className="text-[1.375rem] font-semibold text-ink-soft">ปิดบิลเรียบร้อย</p>
          <p className="num whitespace-nowrap text-[3.75rem] font-bold leading-none tracking-[-0.02em] sm:text-[4.5rem]">฿{baht(done.total)}</p>
          {done.already ? (
            <p role="status" className="max-w-[22rem] rounded-xl bg-mustard-wash px-3 py-2.5 text-sm font-semibold leading-[1.5] text-mustard">บิลนี้ถูกปิดไปแล้วจากอีกเครื่อง ยอดข้างบนคือยอดที่ปิดจริง วิธีจ่ายดูที่ใบเสร็จ</p>
          ) : done.paid.length > 1 ? (
            <ul className={`mt-1 w-full max-w-[22rem] divide-y divide-line rounded-[14px] bg-slip px-2 text-left ${EDGE}`} aria-label="จ่ายด้วย">
              {done.paid.map((p) => (
                <li key={p.method} className="flex min-h-14 items-center gap-2.5 px-2">
                  <span className={`num inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-xl px-3 text-base font-bold ${p.method === "CASH" ? "bg-mustard-wash text-mustard" : "bg-info-wash text-info"}`}>
                    {p.method === "CASH" ? <PayIconCash /> : <IconQr width={20} height={20} aria-hidden="true" />}
                    {p.method === "CASH" ? "เงินสด" : "เงินโอน"}
                  </span>
                  <span className="flex-1" />
                  <span className="num whitespace-nowrap text-lg font-bold">฿{baht(p.amount)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="flex flex-wrap justify-center gap-2" aria-label="จ่ายด้วย">
              {done.paid.map((p) => (
                <li key={p.method} className={`num inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-base font-bold ${p.method === "CASH" ? "bg-mustard-wash text-mustard" : "bg-info-wash text-info"}`}>
                  {p.method === "CASH" ? <PayIconCash /> : <IconQr width={20} height={20} aria-hidden="true" />}
                  {p.method === "CASH" ? "เงินสด" : "เงินโอน"}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="mx-auto flex w-full max-w-[26.25rem] flex-col px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:max-w-none max-lg:bg-paper max-lg:pt-2">
          {done.paid.some((p) => p.method === "PROMPTPAY") && !done.already && <ShopSlip orderId={done.orderId} label={title} />}
          <div className="flex gap-2.5">
            <a className="btn btn-lg flex-1 whitespace-nowrap" href={`/receipt/${done.orderId}?print=1`} target="_blank" rel="noopener"><IconPrint width={20} height={20} aria-hidden="true" /> พิมพ์ใบเสร็จ</a>
            <button className="btn btn-lg flex-1 whitespace-nowrap !bg-paper-deep" onClick={() => { if (Date.now() - doneAt.current > 700) onClose(); }} autoFocus>{doneLabel}</button>
          </div>
        </div>
      </Sheet>
    );
  }

  const ring = (on: boolean) => (on ? "shadow-[inset_0_0_0_2px_var(--color-brand),0_0_0_4px_color-mix(in_srgb,var(--color-brand)_18%,transparent)]" : EDGE);
  const cell = "relative flex min-h-[76px] min-w-0 flex-col justify-between rounded-[14px] px-3 pb-2.5 pt-2 transition-colors duration-[180ms] lowh:max-lg:min-h-[66px] lg:min-h-[84px]";
  const kcls = "flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold leading-normal";
  const field = "num w-full min-w-0 bg-transparent text-right text-[1.875rem] font-bold leading-[1.15] !outline-none placeholder:text-[0.9375rem] placeholder:font-medium placeholder:text-ink-faint lowh:max-lg:text-[1.625rem] lg:text-[2rem]";
  const fmt = (v: string) => (/^\d+$/.test(v) ? Number(v).toLocaleString("en-US") : v);
  const clearBtn = (onClick: () => void) => <button type="button" className="absolute right-0 top-0 grid h-11 min-w-11 place-items-center px-2.5 text-[0.8125rem] font-semibold text-accent-deep" onMouseDown={keep} onClick={onClick}>ล้าง</button>;
  const typeInto = (k: string) => {
    if (target === "discount") setDiscountText(typeKey(discountText, k, true));
    else if (target === "split") setSplitText(typeKey(splitText, k, false));
    else setReceivedText(typeKey(receivedText, k, false));
  };

  const billList = (
    <>
      <ul className="divide-y divide-line">
        {order.items.map((i) => (
          <li key={i.id} className="flex items-baseline gap-3 py-2.5 text-[0.9375rem] leading-[1.5]">
            <span className="num w-7 shrink-0 text-ink-faint">{i.qty}×</span>
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{i.name}{i.note && <span className="block text-[0.8125rem] text-ink-soft">{i.note}</span>}</span>
            <span className="num shrink-0 whitespace-nowrap">฿{baht(i.price * i.qty)}</span>
          </li>
        ))}
      </ul>
      <dl className="num mt-1 space-y-0.5 border-t border-line pt-2 text-sm text-ink-soft">
        <div className="flex justify-between"><dt>รวมรายการ</dt><dd>฿{baht(t.subtotal)}</dd></div>
        {t.discount > 0 && <div className="flex justify-between"><dt>ส่วนลด</dt><dd>−฿{baht(t.discount)}</dd></div>}
        {t.serviceAmount > 0 && <div className="flex justify-between"><dt>ค่าบริการ {shop.serviceBp / 100}%</dt><dd>฿{baht(t.serviceAmount)}</dd></div>}
      </dl>
    </>
  );
  const tableChip = <span className="inline-flex min-h-8 min-w-0 max-w-[62%] shrink-0 items-center gap-1.5 rounded-full bg-brand-wash px-3 text-sm font-bold text-brand-deep"><IconTable width={16} height={16} aria-hidden="true" className="shrink-0" /><span className="min-w-0 truncate">{title}</span></span>;
  const topBar = (
    <div className="relative flex min-h-11 items-center gap-2.5">
      <button type="button" aria-label="ปิด" disabled={pending} onClick={askClose} className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slip ${EDGE}`}><PayIconClose /></button>
      <h2 className="shrink-0 whitespace-nowrap text-[1.1875rem] font-bold leading-[1.4]">คิดเงิน</h2>
      {tableChip}
      <span className="flex-1" />
      {wide ? (
        <span className="hidden items-center gap-2 text-[0.8125rem] text-ink-faint xl:flex"><kbd className="rounded-md bg-paper-deep px-1.5 font-semibold text-ink-soft">Esc</kbd>ปิด</span>
      ) : (
        <button type="button" aria-expanded={recapOpen} onClick={() => setRecapOpen((o) => !o)} className={`inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-xl bg-slip pl-3.5 pr-3 text-[0.9375rem] font-semibold max-[420px]:px-3 ${EDGE}`}><span className="max-[420px]:hidden">รายการ&nbsp;</span><span aria-hidden="true" className="hidden max-[420px]:inline"><IconList width={18} height={18} /></span><span className="sr-only min-[421px]:hidden">รายการ</span><span className="num text-ink-faint max-[420px]:ml-1">{lineCount}</span></button>
      )}
      {!wide && recapOpen && (
        <div className="rise absolute inset-x-0 top-12 z-20 max-h-[60dvh] overflow-y-auto rounded-[18px] bg-slip px-4 py-3 shadow-[0_8px_28px_rgb(43_33_26/.18),0_0_0_1px_rgb(43_33_26/.08)]" role="region" aria-label="รายการในบิล">
          {billList}
        </div>
      )}
    </div>
  );
  const discountToggle = (
    <button type="button" aria-expanded={discountOpen} onClick={() => { setDiscountOpen((o) => !o); setFocused("discount"); }} className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap px-1 text-[0.9375rem] font-semibold text-accent-deep ${wide ? "-ml-1" : ""}`}>
      {t.discount > 0 || discountOpen ? <PayIconPencil /> : <PayIconPlus />}{t.discount > 0 ? `ส่วนลด −฿${baht(t.discount)}` : discountOpen ? "ปิดส่วนลด" : "ใส่ส่วนลด"}
    </button>
  );
  const discountRow = discountOpen && (
    <div className={`flex min-h-14 items-center gap-2.5 rounded-[14px] p-1.5 pl-3.5 ${wide ? "mt-2 bg-paper-deep" : `bg-slip ${EDGE}`}`}>
      <label htmlFor="discount" className="whitespace-nowrap text-[0.9375rem] font-semibold">ส่วนลด</label>
      <div className={`flex min-h-11 min-w-0 flex-1 items-center justify-end gap-1 rounded-[10px] bg-slip px-3 text-[1.375rem] font-bold ${target === "discount" ? "shadow-[inset_0_0_0_2px_var(--color-brand)]" : ""}`}>
        <span aria-hidden="true">฿</span>
        <input id="discount" className="num w-full min-w-0 bg-transparent text-right !outline-none" inputMode="none" onFocus={() => setFocused("discount")} placeholder="พิมพ์ยอดส่วนลด" value={discountText} onChange={(e) => setDiscountText(e.target.value)} aria-invalid={badDiscount} aria-label="ส่วนลด (บาท)" />
      </div>
      <button type="button" className="min-h-11 whitespace-nowrap px-2 text-sm font-semibold text-accent-deep" onClick={() => { setDiscountText(""); setDiscountOpen(false); setFocused("received"); }}>เอาออก</button>
    </div>
  );
  const dueEl = (
    <div className="flex items-end justify-between gap-3">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="whitespace-nowrap text-sm leading-normal text-ink-soft">ยอดที่ต้องชำระ{t.discount > 0 && <s className="num ml-1.5 text-ink-faint">฿{baht(calcTotals({ lines: [{ price: t.subtotal, qty: 1 }], serviceBp: shop.serviceBp }).total)}</s>}</span>
        <b key={t.total} className="num rise block whitespace-nowrap text-[2.5rem] font-bold leading-[1.15] tracking-[-0.01em] lowh:max-lg:text-[2.125rem] lg:text-[3rem]">฿{baht(t.total)}</b>
        {t.serviceAmount > 0 && <span className="num text-[0.8125rem] text-ink-soft">รวมค่าบริการ {shop.serviceBp / 100}% ฿{baht(t.serviceAmount)}</span>}
      </div>
      {!wide && t.subtotal > 0 && discountToggle}
    </div>
  );
  const goSplit = () => { if (!split) { setSplit(true); setParts([]); setSplitText(""); } };
  const goMethod = (m: Method) => { if (split && parts.length > 0 && !window.confirm("ยกเลิกยอดที่รับไว้แล้วในโหมดแบ่งจ่าย?")) return; setSplit(false); setParts([]); setSplitText(""); setMethod(m); };
  const SEG = [
    { id: "CASH", label: "เงินสด", icon: <PayIconCash />, on: !split && method === "CASH", go: () => goMethod("CASH") },
    { id: "PROMPTPAY", label: "พร้อมเพย์", icon: <IconQr width={20} height={20} aria-hidden="true" />, on: !split && method === "PROMPTPAY", go: () => goMethod("PROMPTPAY") },
    { id: "SPLIT", label: "แบ่งจ่าย", icon: <PayIconSplit />, on: split, go: goSplit },
  ];
  const segEl = (
    <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-[14px] bg-paper-deep p-1" role="group" aria-label="วิธีชำระ">
      {SEG.map((x) => (
        <button key={x.id} type="button" aria-pressed={x.on} disabled={x.id === "SPLIT" && t.total === 0} onClick={x.go} className={`flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] px-2.5 text-[0.9375rem] leading-[1.4] transition-colors duration-150 lowh:max-lg:min-h-10 ${x.on ? `bg-slip font-bold ${EDGE}` : "font-medium text-ink-soft"}`}>{x.icon}{x.label}</button>
      ))}
    </div>
  );

  const meterCash = (
    <div className="grid grid-cols-2 gap-2" aria-live="polite">
      <div className={`${cell} bg-slip ${ring(target === "received")}`}>
        <label htmlFor="received" className={`${kcls} text-ink-soft`}>รับมา</label>
        {flt && <span key={flt.id} aria-hidden="true" className="note-float pointer-events-none absolute -top-3 left-3 z-10 rounded-full px-2.5 py-0.5 text-xs font-bold text-white" style={{ background: flt.c }}>+฿{flt.v / 100}</span>}
        {clearBtn(() => { setReceivedText(""); document.getElementById("received")?.focus({ preventScroll: true }); })}
        <div className="flex items-baseline justify-end gap-0.5">
          <input id="received" className={field} inputMode="none" autoComplete="off" onFocus={() => setFocused("received")} placeholder="เว้นว่าง = รับพอดี" value={receivedText === "" ? "" : `฿${fmt(receivedText)}`} onChange={(e) => setReceivedText(e.target.value.replace(/[,฿\s]/g, ""))} aria-invalid={badReceived} />
        </div>
      </div>
      <div className={`${cell} ${cashShort ? "bg-chili-wash text-chili" : "bg-mustard-wash text-mustard"}`}>
        <span className={kcls}>{cashShort ? "ยังขาดอีก" : "เงินทอน"}</span>
        <b key={received === null ? "x" : change} className="num rise block text-right text-[1.875rem] font-bold leading-[1.15] lowh:max-lg:text-[1.625rem] lg:text-[2rem]">฿{baht(received === null ? 0 : Math.abs(change))}</b>
      </div>
    </div>
  );
  const notesEl = <PayNotes wide={wide} onExact={() => { setFocused("received"); setReceivedText(String(t.total / 100)); }} onAdd={(v, c) => { setFocused("received"); setReceivedText(String(((received ?? 0) + v) / 100)); const id = ++floatSeq.current; setFlt({ id, v, c }); setTimeout(() => setFlt((f) => (f?.id === id ? null : f)), 900); }} />;

  const splitChange = parts.reduce((n, x) => n + Math.max(0, x.received - x.amount), 0);
  const addPart = (m: SplitPart["method"]) => { const r = addSplitPart(parts, t.total, splitText, m); if (r) { setParts(r.parts); setSplitText(""); } };
  const splitEl = (
    <div className="flex flex-col gap-2.5">
      <SplitParts parts={parts} onRemove={(i) => setParts(parts.filter((_, j) => j !== i))} />
      <div className="grid grid-cols-2 gap-2" aria-live="polite">
        <div className={`${cell} ${left <= 0 ? "col-span-2 bg-mustard-wash text-mustard" : "bg-paper-deep"}`}>
          <span className={`${kcls} ${left > 0 ? "text-ink-soft" : ""}`}>{left < 0 ? "ยอดบิลเปลี่ยน" : left === 0 ? (splitChange > 0 ? "ทอน" : "รับครบแล้ว") : "เหลืออีก"}</span>
          <b key={left} className="num rise block text-right text-[1.875rem] font-bold leading-[1.15] lg:text-[2rem]">฿{baht(left === 0 ? (splitChange > 0 ? splitChange : t.total) : Math.max(0, left))}</b>
        </div>
        {left > 0 && (
          <div className={`${cell} bg-slip ${ring(true)}`}>
            <label htmlFor="split-amount" className={`${kcls} text-ink-soft`}>คนนี้จ่าย</label>
            {clearBtn(() => { setSplitText(""); document.getElementById("split-amount")?.focus({ preventScroll: true }); })}
            <div className="flex items-baseline justify-end gap-0.5">
              <input id="split-amount" className={field} inputMode="none" autoComplete="off" onFocus={() => setFocused("received")} placeholder={`เว้นว่าง = ฿${baht(left)}`} value={splitText === "" ? "" : `฿${fmt(splitText)}`} onChange={(e) => setSplitText(e.target.value.replace(/[,฿\s]/g, ""))} aria-invalid={splitBad} />
            </div>
          </div>
        )}
      </div>
      {left > 0 && (
        <div role="group" aria-label="หารเท่ากัน" className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-sm font-semibold text-ink-soft">หารเท่า</span>
          {[2, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-label={`หาร ${n} คน`} onMouseDown={keep} onClick={() => setSplitText(String(Math.ceil(t.total / n) / 100))} className={`num inline-flex min-h-11 items-center gap-1 whitespace-nowrap rounded-full bg-slip px-3.5 text-[0.9375rem] ${EDGE}`}>{n} คน</button>
          ))}
        </div>
      )}
      {split && left < 0 && <p role="alert" className="rounded-xl bg-chili-wash px-3 py-2.5 text-sm font-semibold leading-[1.6] text-chili-deep">ยอดที่รับไว้เกินยอดบิลอยู่ <span className="num">฿{baht(-left)}</span> ลบยอดที่รับแล้วแล้วใส่ใหม่ให้ตรงยอดบิล และต้องคืนลูกค้า <span className="num">฿{baht(-left)}</span></p>}
      {left > 0 && used.has("CASH") && used.has("PROMPTPAY") && <p role="alert" className="text-sm font-semibold text-chili-deep">ใช้ครบทั้งสองวิธีแล้วแต่ยังเหลือ ฿{baht(left)} — ลบรายการที่รับไว้ แล้วเพิ่มใหม่</p>}
    </div>
  );
  const typedAmt = splitTyped === null ? left : Math.min(splitTyped, left);
  const cashShown = splitTyped !== null && splitTyped > left ? splitTyped : typedAmt;
  const splitAdds = split && left > 0 && (
    <div className="grid grid-cols-2 gap-2">
      {(["CASH", "PROMPTPAY"] as const).map((m) => {
        const u = used.has(m);
        const dis = u || splitTyped === 0 || splitBad;
        return (
          <button key={m} type="button" disabled={dis} onClick={() => addPart(m)} className={`flex min-h-[52px] min-w-0 flex-wrap items-center justify-center gap-x-2 gap-y-0 rounded-[14px] px-2 py-1 text-base font-bold ${u ? "bg-paper-deep text-ink-faint" : `bg-slip shadow-[inset_0_0_0_1.5px_var(--color-edge)] ${m === "CASH" ? "text-mustard" : "text-info"}`}`}>
            {m === "CASH" ? <PayIconCash /> : <IconQr width={20} height={20} aria-hidden="true" />}
            {u ? <>{m === "CASH" ? "เงินสด" : "พร้อมเพย์"} <small className="font-medium">ใช้แล้ว</small></> : <>+ {m === "CASH" ? "เงินสด" : "พร้อมเพย์"} <span className="num">฿{baht(m === "CASH" ? cashShown : typedAmt)}</span></>}
          </button>
        );
      })}
    </div>
  );
  const qrEl = (
    <div className="flex flex-1 flex-col items-center justify-center gap-2.5 py-1.5 text-center">
      {payload ? (
        <>
          <div className="w-fit rounded-2xl bg-white p-3 shadow-[0_0_0_1px_var(--color-line)]"><QrSvg text={payload} label={`QR พร้อมเพย์ ยอด ${baht(t.total)} บาท`} className="h-56 w-56 lowh:max-lg:h-44 lowh:max-lg:w-44 [&>svg]:h-full [&>svg]:w-full" /></div>
          <p className="text-[0.9375rem] leading-[1.6] text-ink-soft">ให้ลูกค้าสแกนจ่าย <b className="num text-ink">฿{baht(t.total)}</b><br />เข้าบัญชีพร้อมเพย์ของร้าน ดูสลิปก่อนกดยืนยัน</p>
        </>
      ) : (
        <p className="rounded-xl bg-mustard-wash px-3 py-2 text-sm">ยังไม่ได้ตั้งเลขพร้อมเพย์ที่ “ตั้งค่าร้าน” — รับโอนด้วยวิธีอื่นแล้วกดยืนยันหลังเห็นเงินเข้า</p>
      )}
    </div>
  );
  const warnEl = (
    <>
      {moved && !done && (
        <p role="status" className="rounded-xl bg-mustard-wash px-3 py-2.5 text-sm font-semibold leading-[1.5] text-mustard">
          ยอดบิลเปลี่ยนเป็น ฿{baht(calcTotals({ lines: order.items, serviceBp: shop.serviceBp }).total)} (เดิม ฿{baht(calcTotals({ lines: opened.items, serviceBp: shop.serviceBp }).total)}) ปรับให้ในหน้านี้แล้ว ส่วนที่รับไว้ในแบ่งจ่ายยังอยู่ · ถ้าลูกค้าโอนยอดเดิมมาแล้ว ให้รับเพิ่มเฉพาะส่วนต่าง หรือคืนส่วนที่เกิน
        </p>
      )}
      {tried && gone && !done && <p role="status" className="rounded-xl bg-mustard-wash px-3 py-2.5 text-sm font-semibold text-mustard">กดยืนยันครั้งก่อนไม่ได้รับคำตอบ บิลนี้น่าจะปิดไปแล้ว กดยืนยันอีกครั้งเพื่อตรวจ ระบบไม่คิดเงินซ้ำ</p>}
      {changed && (
        <p role="alert" className="rounded-xl bg-chili-wash px-3 py-2.5 text-sm font-semibold text-chili-deep">
          {latest === null ? "บิลนี้ถูกปิดหรือยกเลิกไปแล้ว (อาจมีเครื่องอื่นจัดการไว้)" : "บิลนี้มีรายการเปลี่ยนไปหลังเปิดหน้าคิดเงิน — ปิดแล้วเปิดใหม่เพื่อให้ยอดตรงกับบิลล่าสุด"}
        </p>
      )}
      {t.total === 0 && <p role="alert" className="text-center text-sm font-semibold text-chili-deep">ยอดสุทธิ ฿0 — เท่ากับไม่คิดเงิน ตรวจให้แน่ใจก่อนยืนยัน</p>}
      {typedDiscount > subtotal && <p role="alert" className="text-sm font-semibold text-chili-deep">ส่วนลดเกินยอดรายการ ระบบหักให้สูงสุด ฿{baht(subtotal)}</p>}
      {badDiscount && <p role="alert" className="text-center text-sm font-semibold text-chili-deep">ส่วนลดไม่ใช่ตัวเลข ล้างแล้วพิมพ์ใหม่</p>}
      {badReceived && <p role="alert" className="text-center text-sm font-semibold text-chili-deep">จำนวนเงินที่รับไม่ใช่ตัวเลข ล้างแล้วพิมพ์ใหม่</p>}
      {tooMuch && <p role="alert" className="text-center text-sm font-semibold text-chili-deep">เงินที่รับมากเกินไป (สูงสุด ฿{baht(MAX_CASH_RECEIVED)}) ตรวจจำนวนเงินอีกครั้ง</p>}
      {error && <p role="alert" className="font-bold text-chili-deep">{error}</p>}
    </>
  );
  const goLabel = pending ? "กำลังบันทึก…" : cashShort && !changed ? `ยังขาดอีก ฿${baht(-change)}` : !split && method === "PROMPTPAY" ? "ได้รับเงินแล้ว" : `ยืนยันรับเงิน ฿${baht(t.total)}`;
  const goBtn = !(split && left > 0) && (
    <button type="button" onClick={confirm} disabled={!canGo} className={`flex min-h-[60px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-2xl text-lg font-bold transition-colors duration-150 lowh:max-lg:min-h-[54px] lg:min-h-16 ${canGo ? "bg-brand text-onbrand" : "bg-paper-deep text-ink-faint"}`}>{goLabel}</button>
  );
  const goEl = goBtn && <div className="sticky bottom-0 z-10 -mx-4 bg-paper px-4 pb-1 pt-1 max-lg:shadow-[0_-8px_12px_-8px_var(--color-paper)] lg:static lg:mx-0 lg:bg-transparent lg:p-0">{goBtn}</div>;
  const modeBody = split ? splitEl : method === "CASH" ? meterCash : null;
  const needsPad = (split && (wide || left > 0)) || (!split && method === "CASH") || (discountOpen && focused === "discount");
  const kh = discountOpen ? "[--kh:clamp(2.5rem,calc((100dvh-36.25rem)/4),4.5rem)] max-lg:!gap-1.5" : "[--kh:clamp(3.125rem,calc(3.375rem+(100dvh-41.5rem)*0.1333),4.875rem)]";
  const root = `pay relative flex h-full min-h-0 flex-col gap-2.5 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 [--bh:clamp(2.875rem,calc((100dvh-33rem)/6),3.25rem)] ${kh} lg:px-7 lg:py-5 lg:[--bh:3.75rem] lg:[--kh:4.5rem] xl:[--kh:5.25rem] lowh:max-lg:gap-2 lowh:max-lg:pt-2.5`;
  return (
    <Sheet open page bare dismissible={!pending} onClose={() => !pending && askClose()} title={`คิดเงิน · ${title}`}>
      {wide ? (
        <div className={root}>
          {topBar}
          <div className="flex flex-1 items-center justify-center">
            <div className={`grid w-full items-start justify-center gap-5 pb-11 ${needsPad ? "lg:grid-cols-[minmax(0,18rem)_minmax(0,21rem)_minmax(0,19rem)] xl:grid-cols-[23.75rem_25rem_22.75rem]" : "lg:grid-cols-[minmax(0,18rem)_minmax(0,24rem)] xl:grid-cols-[23.75rem_27.5rem]"}`}>
              <section aria-label="รายการในบิล" className={`rounded-[18px] bg-slip px-4 pb-3 pt-3.5 ${EDGE}`}>
                <h3 className="mb-1 whitespace-nowrap text-base font-bold leading-normal">รายการในบิล <span className="num font-medium text-ink-faint">{lineCount} รายการ · #{order.no}</span></h3>
                {billList}
                {t.subtotal > 0 && discountToggle}
                {discountRow}
              </section>
              <section aria-label="ชำระเงิน" className="flex min-w-0 flex-col gap-3">
                {dueEl}{segEl}{modeBody}
                {!split && method === "CASH" && notesEl}
                {!split && method === "PROMPTPAY" && qrEl}
                {splitAdds}{warnEl}{goEl}
              </section>
              {needsPad && (
                <section aria-label="แป้นตัวเลข">
                  <PayKeys dot={target === "discount"} onKey={typeInto} />
                  <p className="mt-2 hidden text-center text-[0.8125rem] text-ink-faint lg:block">พิมพ์ตัวเลขจากคีย์บอร์ดได้ · <kbd className="rounded-md bg-paper-deep px-1.5 font-semibold text-ink-soft">Enter</kbd> ยืนยัน</p>
                </section>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className={root}>
          {topBar}
          {dueEl}
          {discountRow}
          {segEl}
          {!split && method === "PROMPTPAY" ? qrEl : <span className="min-h-0 flex-1" />}
          {modeBody}
          {!split && method === "CASH" && notesEl}
          {needsPad && <PayKeys dot={target === "discount"} onKey={typeInto} />}
          {splitAdds}
          {warnEl}
          {goEl}
        </div>
      )}
    </Sheet>
  );
}
