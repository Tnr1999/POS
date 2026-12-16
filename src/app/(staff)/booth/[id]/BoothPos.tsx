"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useNow } from "@/lib/useNow";
import { QrSvg } from "@/components/QrSvg";
import { Sheet } from "@/components/Sheet";
import { Stepper } from "@/components/Stepper";
import { ConfirmButton } from "@/components/forms";
import { OnlineBanner } from "@/components/OnlineBanner";
import { IconPrint, IconSearch } from "@/components/icons";
import { baht, parseBaht } from "@/lib/money";
import { promptPayPayload } from "@/lib/promptpay";
import { clock } from "@/lib/time";
import { calcTotals } from "@/lib/totals";
import { useLive } from "@/lib/useLive";
import type { BoothData } from "@/server/booth";
import { cashShortcuts, type ShopPay } from "../../pos/CheckoutSheet";
import { boothSaleAction, voidBoothAction } from "../actions";

type Initial = BoothData & { v: string };
type Method = "CASH" | "PROMPTPAY" | "CARD";
const METHODS: { id: Method; label: string }[] = [
  { id: "CASH", label: "เงินสด" },
  { id: "PROMPTPAY", label: "โอน / พร้อมเพย์" },
  { id: "CARD", label: "บัตร" },
];
const METHOD_LABEL = { CASH: "เงินสด", PROMPTPAY: "โอน", CARD: "บัตร" } as const;
type Cart = Record<string, number>;
const TILE = ["bg-tile-brown", "bg-tile-green", "bg-tile-red", "bg-tile-mustard"] as const;
const DAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** "วันพุธที่ 16 ธ.ค. 21:25" in the shop's own time (UTC+7), whatever the device's zone is set to. */
function shopClock(ms: number) {
  const d = new Date(ms + 7 * 3600_000);
  const hm = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  return `วัน${DAYS[d.getUTCDay()]}ที่ ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${hm}`;
}
type Done = { orderId: string; queueLabel: string; total: number; change: number };

export function BoothPos({ initial, shop }: { initial: Initial; shop: ShopPay }) {
  const { data, stale, refresh } = useLive<Initial>(`/api/live/booth/${initial.booth.id}`, initial, 3000);
  const [cart, setCart] = useState<Cart>({});
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const now = useNow(15000);
  const [paying, setPaying] = useState<number | null>(null); // a counter: each open is a fresh sheet and a fresh submission id
  const [phoneCart, setPhoneCart] = useState(false);
  const [bills, setBills] = useState(false);
  const [done, setDone] = useState<Done | null>(null);

  const byId = useMemo(() => new Map(data.items.map((i) => [i.id, i])), [data.items]);
  // Quantities are clamped to what is in stock right now, so a sold-out item can't linger in the cart.
  const lines = Object.entries(cart)
    .map(([id, qty]) => ({ item: byId.get(id), qty }))
    .filter((l): l is { item: NonNullable<typeof l.item>; qty: number } => !!l.item && l.qty > 0)
    .map((l) => ({ ...l, qty: l.item.trackStock ? Math.min(l.qty, Math.max(0, l.item.stock)) : l.qty }))
    .filter((l) => l.qty > 0);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const subtotal = lines.reduce((s, l) => s + l.item.price * l.qty, 0);
  const totals = calcTotals({ lines: lines.map((l) => ({ price: l.item.price, qty: l.qty })), serviceBp: shop.serviceBp, vatBp: shop.vatBp, vatIncluded: shop.vatIncluded });

  const needle = q.trim().toLowerCase();
  const shown = data.items.filter((i) => (cat === "all" || i.categoryId === cat) && (!needle || i.name.toLowerCase().includes(needle)));
  const catIndex = new Map(data.categories.map((c, i) => [c.id, i]));
  const add = (id: string) => setCart((c) => ({ ...c, [id]: (c[id] ?? 0) + 1 }));
  const setQty = (id: string, n: number) => setCart((c) => ({ ...c, [id]: Math.max(0, n) }));
  const inCart = (id: string) => lines.find((l) => l.item.id === id)?.qty ?? 0;

  const cartBody = (
    <CartBody lines={lines} totals={totals} shop={shop} nextQueue={data.nextQueue} count={count} onQty={setQty} onClear={() => setCart({})} onPay={() => { setPhoneCart(false); setPaying((n) => (n ?? 0) + 1); }} />
  );

  return (
    <>
      <OnlineBanner stale={stale} />
      <div className="md:grid md:grid-cols-[1fr_24rem]">
        <section className="min-w-0 px-3 pb-40 pt-4 md:px-5 md:pb-8">
          <header className="flex flex-wrap items-start gap-3">
            <div className="mr-auto min-w-0">
              <h1 className="text-2xl md:text-[1.7rem]">{data.booth.name}</h1>
              <p className="num text-sm text-ink-faint" suppressHydrationWarning>{shopClock(now)} · วันนี้ {data.today.bills} บิล · ฿{baht(data.today.total)}</p>
            </div>
            <Link className="btn btn-sm btn-quiet" href="/booth">เปลี่ยนบูธ</Link>
          </header>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1">
              <IconSearch width={18} height={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
              <input className="field !min-h-12 !rounded-[14px] !pl-11" type="search" placeholder="ค้นหาเมนู…" aria-label="ค้นหาเมนู" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="seg" role="group" aria-label="มุมมอง">
              <span aria-pressed="true">ขาย</span>
              <Link href={`/booth/${data.booth.id}/summary`}>สรุปยอดวันนี้</Link>
            </div>
            <button className="btn btn-sm" onClick={() => setBills(true)}>บิลล่าสุด</button>
          </div>

          {data.categories.length > 1 && (
            <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="หมวดหมู่">
              {[{ id: "all", name: "ทั้งหมด" }, ...data.categories].map((c) => (
                <button key={c.id} role="tab" aria-selected={cat === c.id} onClick={() => setCat(c.id)} className="chip shrink-0">{c.name}</button>
              ))}
            </div>
          )}

          {data.items.length === 0 ? (
            <p className="card mt-8 border-dashed px-4 py-10 text-center text-ink-faint">
              บูธนี้ยังไม่มีเมนู ให้เจ้าของร้านไปที่ จัดการ → เมนู แล้วเลือก “ขายที่” เป็นบูธนี้
            </p>
          ) : shown.length === 0 ? (
            <p className="mt-8 text-center text-ink-faint">ไม่พบเมนูที่ค้นหา</p>
          ) : (
            <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 xl:grid-cols-4">
              {shown.map((it) => {
                const out = it.trackStock && it.stock <= 0;
                const n = inCart(it.id);
                const maxed = it.trackStock && n >= it.stock;
                // colour follows the category; with a single category, vary by item so the grid is easy to scan
                const color = TILE[(data.categories.length > 1 && it.categoryId ? catIndex.get(it.categoryId) ?? 1 : data.items.indexOf(it)) % TILE.length];
                return (
                  <li key={it.id}>
                    <button
                      className="group relative flex w-full flex-col gap-2.5 text-left active:scale-[.98] disabled:opacity-50"
                      onClick={() => add(it.id)}
                      disabled={out || maxed}
                      aria-label={`เพิ่ม ${it.name} ราคา ${baht(it.price)} บาท${out ? " หมดแล้ว" : ""}`}
                    >
                      <span className={`relative block aspect-square w-full overflow-hidden rounded-lg ${it.imageUrl ? "bg-brand-wash" : color} shadow-[0_1px_0_rgb(15_26_20/.06)] transition group-hover:ring-[3px] group-hover:ring-ink group-active:ring-accent ${n > 0 ? "ring-[3px] ring-accent" : ""}`}>
                        {it.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={it.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                        ) : (
                          <span className="display grid h-full w-full place-items-center text-6xl text-white" aria-hidden="true">{Array.from(it.name)[0]}</span>
                        )}
                        {n > 0 && <span className="num display absolute left-2.5 top-2.5 grid h-8 min-w-8 place-items-center rounded-full bg-accent px-2.5 font-semibold text-white">{n}</span>}
                        {it.trackStock && (
                          <span className={`num absolute bottom-2.5 left-2.5 rounded-sm bg-slip/95 px-2 py-0.5 text-[11px] font-semibold ${out || it.stock <= 5 ? "text-chili-deep" : "text-ink"}`}>{out ? "หมด" : `เหลือ ${it.stock}`}</span>
                        )}
                      </span>
                      <span className="block px-0.5 text-[15px] font-medium leading-snug">{it.name}</span>
                      <span className="flex items-center justify-between px-0.5">
                        <span className="num display text-[19px]"><span className="mr-0.5 text-[13px] font-medium text-ink-faint">฿</span>{baht(it.price)}</span>
                        <span aria-hidden="true" className="grid h-[34px] w-[34px] place-items-center rounded-full bg-ink text-[22px] leading-none text-paper group-hover:bg-accent group-hover:text-white">+</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* tablet / desktop: the cart sits beside the menu */}
        <aside className="no-print sticky top-0 hidden h-dvh p-4 pl-0 md:flex" aria-label="ตะกร้า"><div className="receipt my-2 flex min-h-0 flex-1 flex-col p-5">{cartBody}</div></aside>
      </div>

      {/* phone: a bar above the bottom nav, opens the cart */}
      <div className="no-print fixed inset-x-0 bottom-14 z-30 border-t border-line bg-slip p-2 md:hidden">
        <button className="btn btn-pay btn-lg w-full justify-between" onClick={() => setPhoneCart(true)} disabled={count === 0}>
          <span>{count === 0 ? "ยังไม่ได้เลือก" : `ตะกร้า ${count} ชิ้น`}</span>
          <span className="num">฿{baht(totals.total)}</span>
        </button>
      </div>
      <Sheet open={phoneCart} onClose={() => setPhoneCart(false)} title="ตะกร้า">
        <div className="flex min-h-[50vh] flex-col">{cartBody}</div>
      </Sheet>

      {paying !== null && (
        <PaySheet
          key={paying}
          boothId={data.booth.id}
          lines={lines.map((l) => ({ menuItemId: l.item.id, qty: l.qty }))}
          subtotal={subtotal}
          shop={shop}
          onClose={() => setPaying(null)}
          onSold={async (r) => { setCart({}); setPaying(null); setDone(r); await refresh(); }}
          onFail={async () => { await refresh(); }}
        />
      )}

      <Sheet open={done !== null} onClose={() => setDone(null)} title="รับเงินแล้ว">
        {done && (
          <div className="py-2 text-center">
            <p className="text-sm font-bold text-ink-faint">คิวของลูกค้า</p>
            <p className="num display text-7xl leading-none">{done.queueLabel}</p>
            <p className="num mt-5 text-lg">ยอด <span className="display text-3xl">฿{baht(done.total)}</span></p>
            {done.change > 0 && <p className="mt-2 text-lg">เงินทอน <span className="num display text-4xl text-herb">฿{baht(done.change)}</span></p>}
            <div className="mt-6 flex gap-3">
              <a className="btn btn-lg flex-1" href={`/receipt/${done.orderId}?print=1`} target="_blank" rel="noopener"><IconPrint width={20} height={20} /> ใบเสร็จ</a>
              <button className="btn btn-ink btn-lg flex-1" onClick={() => setDone(null)} autoFocus>ขายต่อ</button>
            </div>
          </div>
        )}
      </Sheet>

      <Sheet open={bills} onClose={() => setBills(false)} title="บิลล่าสุดของบูธนี้" wide>
        {data.recent.length === 0 ? (
          <p className="py-8 text-center text-ink-faint">ยังไม่มีบิลวันนี้</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.recent.map((b) => (
              <li key={b.id} className="flex items-start gap-3 py-3">
                <span className="num display w-14 shrink-0 text-2xl">{b.label}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm">{b.summary}</span>
                  <span className="num block text-xs text-ink-faint">{clock(b.paidAt)} · {b.method ? METHOD_LABEL[b.method] : ""}</span>
                </span>
                <span className="num display">฿{baht(b.total)}</span>
                <ConfirmButton
                  className="btn btn-quiet btn-sm"
                  label="ยกเลิก"
                  title={`ยกเลิกบิล ${b.label}?`}
                  message={`คืนเงิน ฿${baht(b.total)} ให้ลูกค้า บิลนี้จะไม่ถูกนับในยอดขาย และสต็อกที่ตัดไปจะกลับคืน`}
                  confirmLabel="ยกเลิกบิล"
                  onConfirm={async () => {
                    const r = await voidBoothAction(b.id);
                    if (!r.ok) return { ok: false, error: r.error };
                    await refresh();
                    return { ok: true, message: r.changed ? `ยกเลิกบิล ${b.label} แล้ว` : "บิลนี้ถูกจัดการไปแล้ว" };
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </>
  );
}

function CartBody({ lines, totals, shop, nextQueue, count, onQty, onClear, onPay }: {
  lines: { item: { id: string; name: string; price: number; trackStock: boolean; stock: number }; qty: number }[];
  totals: { subtotal: number; discount: number; serviceAmount: number; vatAmount: number; total: number };
  shop: ShopPay; nextQueue: string; count: number; onQty: (id: string, n: number) => void; onClear: () => void; onPay: () => void;
}) {
  const pct = (bp: number) => `${bp / 100}`;
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[13px] font-medium text-ink-faint">ออเดอร์ใหม่ · คิวถัดไป</p>
          <h2 className="num text-[1.75rem] font-bold leading-tight">{nextQueue}</h2>
        </div>
        {count > 0 && <button className="p-2 text-[13px] text-ink-faint underline" onClick={onClear}>ล้างทั้งหมด</button>}
      </div>
      <ul className="mt-3 min-h-0 flex-1 divide-y divide-dashed divide-line overflow-y-auto border-t border-dashed border-line">
        {lines.length === 0 && <li className="py-10 text-center text-ink-faint">แตะเมนูเพื่อเพิ่มลงออเดอร์</li>}
        {lines.map(({ item, qty }) => (
          <li key={item.id} className="flex items-center gap-2 py-2">
            <span className="min-w-0 flex-1">
              <span className="block leading-tight">{item.name}</span>
              <span className="num text-sm text-ink-faint">฿{baht(item.price * qty)}</span>
            </span>
            <Stepper value={qty} onChange={(n) => onQty(item.id, n)} max={item.trackStock ? item.stock : 99} label={item.name} />
          </li>
        ))}
      </ul>
      <div className="mt-2">
        <dl className="num space-y-1 text-sm text-ink-soft">
          <div className="flex justify-between"><dt>รวมย่อย</dt><dd>฿{baht(totals.subtotal)}</dd></div>
          {totals.serviceAmount > 0 && <div className="flex justify-between"><dt>ค่าบริการ {pct(shop.serviceBp)}%</dt><dd>฿{baht(totals.serviceAmount)}</dd></div>}
          {shop.vatBp > 0 && <div className="flex justify-between"><dt>VAT {pct(shop.vatBp)}%{shop.vatIncluded ? " (รวมในราคา)" : ""}</dt><dd>฿{baht(totals.vatAmount)}</dd></div>}
        </dl>
        <div className="mb-3 mt-3 flex items-baseline justify-between border-t-2 border-ink pt-3">
          <span className="font-medium">ยอดสุทธิ</span>
          <span className="num display text-4xl font-bold leading-none">฿{baht(totals.total)}</span>
        </div>
        <button className="btn btn-pay btn-lg !min-h-[3.75rem] w-full !rounded-2xl !text-lg" onClick={onPay} disabled={count === 0}>รับเงิน</button>
      </div>
    </>
  );
}

function PaySheet({ boothId, lines, subtotal, shop, onClose, onSold, onFail }: {
  boothId: string; lines: { menuItemId: string; qty: number }[]; subtotal: number; shop: ShopPay;
  onClose: () => void; onSold: (r: Done) => Promise<void>; onFail: () => Promise<void>;
}) {
  const [method, setMethod] = useState<Method>("CASH");
  const [receivedText, setReceivedText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // One id per opening of this sheet: if the response is lost and the button is pressed again, the server returns the same sale.
  const [submissionId] = useState(() => crypto.randomUUID());

  const t = useMemo(
    () => calcTotals({ lines: [{ price: subtotal, qty: 1 }], serviceBp: shop.serviceBp, vatBp: shop.vatBp, vatIncluded: shop.vatIncluded }),
    [subtotal, shop],
  );
  const received = receivedText === "" ? null : parseBaht(receivedText);
  const short = method === "CASH" && (received === null ? t.total : received) < t.total;
  const change = method === "CASH" && received !== null ? received - t.total : 0;
  const payload = method === "PROMPTPAY" && shop.promptPayId ? promptPayPayload(shop.promptPayId, t.total) : null;

  function confirm() {
    setError(null);
    start(async () => {
      const r = await boothSaleAction({ boothId, submissionId, method, lines, ...(method === "CASH" ? { received: received ?? t.total } : {}) });
      if (!r.ok) { setError(r.error); await onFail(); return; }
      await onSold({ orderId: r.orderId, queueLabel: r.queueLabel, total: r.total, change: r.change });
    });
  }

  return (
    <Sheet
      open
      onClose={() => !pending && onClose()}
      title="รับเงิน"
      footer={
        <div className="space-y-2">
          {error && <p role="alert" className="font-bold text-chili-deep">{error}</p>}
          <button className="btn btn-pay btn-lg w-full" onClick={confirm} disabled={pending || short}>
            {pending ? "กำลังบันทึก…" : `ยืนยันรับเงิน ฿${baht(t.total)}`}
          </button>
        </div>
      }
    >
      <div className="flex items-baseline justify-between">
        <span className="display text-lg">ยอดที่ต้องจ่าย</span>
        <span className="num display text-5xl">฿{baht(t.total)}</span>
      </div>

      <fieldset className="mt-5">
        <legend className="label">วิธีชำระเงิน</legend>
        <div className="grid grid-cols-3 gap-2">
          {METHODS.map((m) => (
            <label key={m.id} className={`btn btn-lg cursor-pointer text-center leading-tight has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand ${method === m.id ? "btn-ink" : ""}`}>
              <input type="radio" name="method" value={m.id} checked={method === m.id} onChange={() => setMethod(m.id)} className="sr-only" />
              {m.label}
            </label>
          ))}
        </div>
      </fieldset>

      {method === "CASH" && (
        <div className="mt-5">
          <label htmlFor="received" className="label">รับเงินมา (บาท)</label>
          <input id="received" className="field num !min-h-14 text-2xl" inputMode="decimal" placeholder={baht(t.total)} value={receivedText} onChange={(e) => setReceivedText(e.target.value)} autoFocus />
          <div className="mt-2 flex flex-wrap gap-2">
            {cashShortcuts(t.total).map((v) => (
              <button key={v} type="button" className="btn num" onClick={() => setReceivedText(String(v / 100))}>{v === t.total ? "พอดี" : `฿${baht(v)}`}</button>
            ))}
          </div>
          <p className="mt-3 text-lg" aria-live="polite">
            {received === null ? null : change >= 0 ? (
              <>เงินทอน <span className="num display text-4xl text-herb">฿{baht(change)}</span></>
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
              <div className="mx-auto w-fit rounded-lg border border-line bg-white p-3">
                <QrSvg text={payload} label={`QR พร้อมเพย์ ยอด ${baht(t.total)} บาท`} className="h-64 w-64 [&>svg]:h-full [&>svg]:w-full" />
              </div>
              <p className="mt-2 text-sm text-ink-faint">ให้ลูกค้าสแกน ดูว่าเงินเข้าแล้วค่อยกดยืนยัน</p>
            </>
          ) : (
            <p className="rounded-lg bg-mustard-wash px-3 py-2 text-sm">ยังไม่ได้ตั้งเลขพร้อมเพย์ที่ “ตั้งค่าร้าน” — รับโอนด้วยวิธีอื่นแล้วกดยืนยันได้เลย</p>
          )}
        </div>
      )}

      {method === "CARD" && <p className="mt-5 rounded-lg bg-paper-deep px-3 py-2 text-sm">รูดบัตรให้ครบ ฿{baht(t.total)} แล้วกดยืนยัน</p>}
    </Sheet>
  );
}
