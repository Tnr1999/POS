"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useNow } from "@/lib/useNow";
import { QrSvg } from "@/components/QrSvg";
import { Keypad } from "@/components/Keypad";
import { Sheet } from "@/components/Sheet";
import { Stepper } from "@/components/Stepper";
import { OnlineBanner } from "@/components/OnlineBanner";
import { CategoryTiles, MenuCard, menuGridClass } from "@/components/pos/MenuCard";
import { BoothTint } from "@/components/BoothTint";
import { IconCheck, IconPrint, IconSearch } from "@/components/icons";
import { baht, parseBaht } from "@/lib/money";
import { resolvePicks, type OptionGroup, type Pick } from "@/lib/options";
import { promptPayPayload } from "@/lib/promptpay";
import { isLow } from "@/lib/stock";
import { clock } from "@/lib/time";
import { calcTotals } from "@/lib/totals";
import { useLive } from "@/lib/useLive";
import { boothStyle } from "@/lib/boothColor";
import { rememberBooth } from "@/lib/lastBooth";
import type { BoothData } from "@/server/booth";
import { type ShopPay } from "../../shop/CheckoutSheet";
import { logoutAction } from "@/app/login/actions";
import { boothSaleAction, voidBoothAction } from "../actions";
import { VoidSheet } from "./VoidSheet";

type Initial = BoothData & { v: string };
type Method = "CASH" | "PROMPTPAY";
const METHODS: { id: Method; label: string }[] = [
  { id: "CASH", label: "เงินสด" },
  { id: "PROMPTPAY", label: "โอน / พร้อมเพย์" },
];
const METHOD_LABEL = { CASH: "เงินสด", PROMPTPAY: "โอน", CARD: "บัตร" } as const; // CARD: bills paid before card was removed
/** A cart line is an item plus the options picked for it; the same item with other options is another line. */
type Cart = Record<string, { itemId: string; picks: Pick[]; qty: number }>;
const lineKey = (itemId: string, picks: Pick[]) => `${itemId}|${picks.map((p) => `${p.group}=${p.choice}`).sort().join(",")}`;
const DAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** "วันพุธที่ 16 ธ.ค. 21:25" in the shop's own time (UTC+7), whatever the device's zone is set to. */
function shopClock(ms: number) {
  const d = new Date(ms + 7 * 3600_000);
  const hm = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  return `วัน${DAYS[d.getUTCDay()]}ที่ ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${hm}`;
}
type Done = { orderId: string; queueLabel: string; total: number; change: number };

export function BoothPos({ initial, shop, sellerName }: { initial: Initial; shop: ShopPay; sellerName: string | null }) {
  const { data, stale, refresh } = useLive<Initial>(`/api/live/booth/${initial.booth.id}`, initial, 3000);
  // this device now "belongs" to this booth: the picker and the summary tab jump straight back here
  useEffect(() => { rememberBooth({ id: initial.booth.id, name: initial.booth.name }); }, [initial.booth.id, initial.booth.name]);
  const [cart, setCart] = useState<Cart>({});
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const now = useNow();
  const [paying, setPaying] = useState<number | null>(null); // a counter: each open is a fresh sheet and a fresh submission id
  const [phoneCart, setPhoneCart] = useState(false);
  const [bills, setBills] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [cleared, setCleared] = useState<Cart | null>(null); // the cart just cleared, so one tap brings it back
  const [choosing, setChoosing] = useState<string | null>(null); // item whose options are being picked
  const [voiding, setVoiding] = useState<{ id: string; label: string; total: number } | null>(null);

  const byId = useMemo(() => new Map(data.items.map((i) => [i.id, i])), [data.items]);
  const boothCatCounts = useMemo(() => { const m: Record<string, number> = {}; for (const i of data.items) if (i.categoryId) m[i.categoryId] = (m[i.categoryId] ?? 0) + 1; return m; }, [data.items]);
  // Quantities are clamped to what is in stock right now (shared by every line of the same item),
  // so a sold-out item can't linger in the cart. A line whose options no longer fit the item is dropped.
  const left = new Map(data.items.map((i) => [i.id, i.trackStock ? Math.max(0, i.stock) : Infinity]));
  const lines = Object.entries(cart).flatMap(([key, l]) => {
    const item = byId.get(l.itemId);
    if (!item || l.qty <= 0) return [];
    let opt: { delta: number; label: string };
    try { opt = resolvePicks(item.options, l.picks); } catch { return []; }
    const qty = Math.min(l.qty, left.get(item.id) ?? 0);
    if (qty <= 0) return [];
    left.set(item.id, (left.get(item.id) ?? 0) - qty);
    return [{ key, item, picks: l.picks, label: opt.label, unit: Math.max(0, item.price + opt.delta), qty }];
  });
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const subtotal = lines.reduce((s, l) => s + l.unit * l.qty, 0);
  const totals = calcTotals({ lines: lines.map((l) => ({ price: l.unit, qty: l.qty })), serviceBp: shop.serviceBp });

  const needle = q.trim().toLowerCase();
  const lowItems = data.items.filter((i) => i.trackStock && isLow(i.stock)).sort((a, b) => a.stock - b.stock);
  const shown = data.items.filter((i) => (cat === "all" || i.categoryId === cat) && (!needle || i.name.toLowerCase().includes(needle)));
  const addLine = (itemId: string, picks: Pick[]) => {
    setCleared(null);
    const key = lineKey(itemId, picks);
    setCart((c) => ({ ...c, [key]: { itemId, picks, qty: (c[key]?.qty ?? 0) + 1 } }));
  };
  const add = (id: string) => { if ((byId.get(id)?.options.length ?? 0) > 0) setChoosing(id); else addLine(id, []); };
  const setQty = (key: string, n: number) => setCart((c) => (c[key] ? { ...c, [key]: { ...c[key], qty: Math.max(0, n) } } : c));
  const inCart = (id: string) => lines.filter((l) => l.item.id === id).reduce((s, l) => s + l.qty, 0);

  const cartBody = (
    <CartBody lines={lines} totals={totals} shop={shop} nextQueue={data.nextQueue} count={count} onQty={setQty} onClear={() => { setCleared(cart); setCart({}); }} undo={cleared ? () => { setCart(cleared); setCleared(null); } : undefined} onPay={() => { setPhoneCart(false); setPaying((n) => (n ?? 0) + 1); }} />
  );

  return (
    <>
      <OnlineBanner stale={stale} />
      <BoothTint prefix={data.booth.prefix} />
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_min(21.25rem,40vw)] 2xl:grid-cols-[minmax(0,1fr)_clamp(340px,22vw,420px)]" style={boothStyle(data.booth.prefix)}>
        <section className="min-w-0 px-4 pb-[calc(var(--nav-h)+6rem)] pt-3 lg:px-6 lg:pb-8 short:pb-24 short:pt-2">
          <header>
            <div className="flex items-center gap-2">
              <h1 className="min-w-0 truncate text-xl font-semibold leading-[1.45] lg:text-2xl">{data.booth.name}</h1>
              <Link href="/event?pick=1" className="btn btn-sm shrink-0 !rounded-full !px-3" aria-label={`บูธ ${data.booth.name} เปลี่ยนบูธ`}><span className="bg-booth num grid h-6 min-w-6 place-items-center rounded px-1 text-sm font-bold" aria-hidden="true">{data.booth.prefix}</span>เปลี่ยน ▾</Link>
              <p className="ml-auto shrink-0 text-right leading-tight lg:hidden"><span className="block text-xs text-ink-soft">คิวถัดไป</span><span className="num display block text-2xl font-bold">{data.nextQueue}</span></p>
            </div>
            <div className="num flex flex-wrap items-center gap-x-3 text-[0.8125rem] leading-5 text-ink-soft" suppressHydrationWarning>
              <span className="max-sm:hidden">{shopClock(now)}</span>
              <span className="whitespace-nowrap">ยอดวันนี้ <strong className="text-ink">฿{baht(data.today.total)}</strong> · {data.today.bills} บิล</span>
              {sellerName && (
                <span className="inline-flex items-center gap-2">ผู้ขาย: <strong className="text-ink">{sellerName}</strong>
                  <form action={logoutAction}><button className="btn btn-sm">เปลี่ยนคน</button></form></span>
              )}
            </div>
          </header>

          <div className="mt-5" />

          {lowItems.length > 0 && (
            <p role="status" className="mt-3 rounded-xl bg-chili-wash px-4 py-2.5 text-sm font-medium text-chili-deep">
              ของใกล้หมด: {lowItems.map((i) => `${i.name} ${i.stock <= 0 ? "(หมดแล้ว)" : `(เหลือ ${i.stock})`}`).join(" · ")}
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 basis-36">
              <IconSearch width={20} height={20} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-faint" />
              <input className="field !rounded-full !border-line !pl-12" type="search" placeholder="ค้นหาเมนู…" aria-label="ค้นหาเมนู" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <button className="btn shrink-0" onClick={() => setBills(true)}>บิลล่าสุด</button>
          </div>

          {data.categories.length > 1 && <div className="mt-2"><CategoryTiles categories={data.categories} value={cat} onChange={setCat} emptyCheck={boothCatCounts} /></div>}

          {data.items.length === 0 ? (
            <p className="card mt-8 border-dashed px-4 py-10 text-center text-ink-faint">
              บูธนี้ยังไม่มีเมนู ให้เจ้าของร้านไปที่ จัดการ → เมนู แล้วเลือก “ขายที่” เป็นบูธนี้
            </p>
          ) : shown.length === 0 ? (
            <p className="mt-8 text-center text-ink-faint">ไม่พบเมนูที่ค้นหา</p>
          ) : (
            <ul className={`mt-3 ${menuGridClass(true)}`}>
              {shown.map((it) => {
                const n = inCart(it.id);
                return (
                  <li key={it.id}>
                    <MenuCard cafe photo item={it} categories={data.categories} qty={n} hint={it.options.length > 0 ? "เลือกตัวเลือกได้" : undefined} maxed={it.trackStock && n >= it.stock} onAdd={() => add(it.id)} />
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* tablet / desktop: the cart sits beside the menu */}
        <aside className="no-print sticky top-0 hidden h-dvh p-3 lg:flex" aria-label="ตะกร้า"><div className="surface flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">{cartBody}</div></aside>
      </div>

      {/* phone: a bar above the bottom nav, opens the cart */}
      {count > 0 && (
      <div className="no-print fixed inset-x-0 bottom-[var(--nav-h)] z-30 flex items-center gap-3 border-t border-line bg-slip px-3 py-2 sm:px-4 lg:hidden short:bottom-0 short:left-16">
        <button className="min-h-12 min-w-0 flex-1 text-left" onClick={() => setPhoneCart(true)} disabled={count === 0} aria-label="ดูตะกร้า">
          <span className="block truncate text-sm text-ink-soft">{count === 0 ? "ยังไม่ได้เลือก" : `ตะกร้า · ${count} ชิ้น`}</span>
          <span className="num display block text-2xl font-bold leading-tight">฿{baht(totals.total)}</span>
        </button>
        <button className="btn btn-brand btn-lg shrink-0" onClick={() => setPaying((n) => (n ?? 0) + 1)} disabled={count === 0}>รับเงิน</button>
      </div>
      )}
      <Sheet side open={phoneCart} onClose={() => setPhoneCart(false)} title="ตะกร้า">
        <div className="-mx-4 -my-4 flex min-h-[50vh] flex-col">{cartBody}</div>
      </Sheet>

      {paying !== null && (
        <PaySheet
          key={paying}
          boothId={data.booth.id}
          lines={lines.map((l) => ({ menuItemId: l.item.id, qty: l.qty, picks: l.picks }))}
          bill={lines.map((l) => ({ key: l.key, name: l.item.name + (l.label ? ` · ${l.label}` : ""), qty: l.qty, sum: l.unit * l.qty }))}
          subtotal={subtotal}
          shop={shop}
          onClose={() => setPaying(null)}
          onSold={async (r) => { setCart({}); setCleared(null); setPaying(null); setDone(r); await refresh(); }}
          onFail={async () => { await refresh(); }}
        />
      )}

      {done && <DoneScreen done={done} onNext={() => setDone(null)} />}

      {choosing && byId.get(choosing) && (
        <OptionSheet
          key={choosing}
          name={byId.get(choosing)!.name}
          price={byId.get(choosing)!.price}
          groups={byId.get(choosing)!.options}
          onClose={() => setChoosing(null)}
          onAdd={(picks) => { addLine(choosing, picks); setChoosing(null); }}
        />
      )}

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
                <span className="num display mr-3">฿{baht(b.total)}</span>
                <button className="btn btn-danger btn-sm" onClick={() => setVoiding({ id: b.id, label: b.label, total: b.total })}>ยกเลิก</button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>

      {voiding && (
        <VoidSheet
          key={voiding.id}
          open
          onClose={() => setVoiding(null)}
          label={voiding.label}
          total={baht(voiding.total)}
          onConfirm={async (reason) => {
            const r = await voidBoothAction(voiding.id, reason);
            if (!r.ok) return { ok: false, error: r.error };
            await refresh();
            return { ok: true, message: r.changed ? `ยกเลิกบิล ${voiding.label} แล้ว` : "บิลนี้ถูกจัดการไปแล้ว" };
          }}
        />
      )}
    </>
  );
}

function CartBody({ lines, totals, shop, nextQueue, count, onQty, onClear, onPay, undo }: {
  lines: { key: string; item: { id: string; name: string; trackStock: boolean; stock: number }; label: string; unit: number; qty: number }[];
  totals: { subtotal: number; discount: number; serviceAmount: number; total: number };
  shop: ShopPay; nextQueue: string; count: number; onQty: (key: string, n: number) => void; onClear: () => void; onPay: () => void; undo?: () => void;
}) {
  const pct = (bp: number) => `${bp / 100}`;
  return (
    <>
      <div className="flex items-center justify-between gap-2 px-5 pb-3 pt-5">
        <h2 className="text-xl font-semibold">{count > 0 ? <>ออเดอร์ <span className="num text-sm font-normal text-ink-faint">{count} ชิ้น</span></> : "ออเดอร์ใหม่"}</h2>
        <div className="flex items-center gap-1">
          <span className="num rounded-full bg-brand-wash px-2.5 py-0.5 text-sm font-semibold text-accent-deep" aria-label={`คิวถัดไป ${nextQueue}`}>คิว {nextQueue}</span>
          {count > 0 && <button className="btn btn-sm btn-quiet text-ink-soft" onClick={onClear}>ล้าง</button>}
        </div>
      </div>
      <ul className="min-h-0 min-w-0 flex-1 divide-y divide-line overflow-y-auto px-5" aria-live="polite">
        {lines.length === 0 && (
          <li className="py-10 text-center text-ink-faint">
            {undo ? (
              <>ล้างตะกร้าแล้ว <button className="btn btn-sm ml-1" onClick={undo}>เอากลับคืน</button></>
            ) : "แตะเมนูเพื่อเพิ่มลงออเดอร์"}
          </li>
        )}
        {lines.map(({ key, item, label, unit, qty }) => (
          <li key={key} className="flex items-center gap-3 py-3">
            <Stepper value={qty} onChange={(n) => onQty(key, n)} max={item.trackStock ? item.stock : 99} label={label ? `${item.name} ${label}` : item.name} />
            <span className="min-w-0 flex-1">
              <span className="block break-words font-medium leading-tight [overflow-wrap:anywhere]">{item.name}</span>
              {label && <span className="block break-words text-sm leading-snug text-ink-soft [overflow-wrap:anywhere]">{label}</span>}
            </span>
            <span className="num shrink-0 font-semibold">฿{baht(unit * qty)}</span>
          </li>
        ))}
      </ul>
      <div className="px-5 pb-4 pt-3">
        {totals.serviceAmount > 0 && (
          <dl className="num mb-1 space-y-1 text-sm text-ink-soft">
            <div className="flex justify-between"><dt>รวมย่อย</dt><dd>฿{baht(totals.subtotal)}</dd></div>
            <div className="flex justify-between"><dt>ค่าบริการ {pct(shop.serviceBp)}%</dt><dd>฿{baht(totals.serviceAmount)}</dd></div>
          </dl>
        )}
        <div className="mb-3 flex items-baseline justify-between">
          <span className="text-xl font-semibold">รวม</span>
          <span className="num display text-4xl font-bold leading-none">฿{baht(totals.total)}</span>
        </div>
        <button className="btn btn-brand btn-lg w-full" onClick={onPay} disabled={count === 0}>{count === 0 ? "ยังไม่มีรายการ" : `เก็บเงิน ฿${baht(totals.total)}`}</button>
        <p className="mt-2 text-center text-sm text-ink-faint">ไม่มีส่งครัว ตัดแล้วขึ้นได้เลย</p>
      </div>
    </>
  );
}

/** Full screen after a sale: the queue number is what staff call out, so it is the biggest thing on screen. */
function DoneScreen({ done, onNext }: { done: Done; onNext: () => void }) {
  return (
    <div className="no-print fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-paper p-5" role="dialog" aria-modal="true" aria-label={`รับเงินแล้ว คิว ${done.queueLabel}`}>
      <div className="w-full max-w-md text-center">
        <p className="inline-flex items-center gap-2 text-lg font-semibold text-ok"><IconCheck width={22} height={22} aria-hidden="true" /> รับเงินแล้ว</p>
        <p className="mt-4 text-sm font-semibold text-ink-faint">คิวของลูกค้า</p>
        <div className="bg-booth mx-auto mt-2 w-fit min-w-56 rounded-3xl px-10 py-6">
          <p className="num display text-[7rem] font-bold leading-none">{done.queueLabel}</p>
        </div>
        <p className="num mt-7 text-lg">ยอด <span className="display text-3xl font-bold">฿{baht(done.total)}</span></p>
        {done.change > 0 && <p className="mt-1 text-lg">เงินทอน <span className="num display text-5xl font-bold text-ok">฿{baht(done.change)}</span></p>}
        <div className="mt-8 flex gap-3">
          <a className="btn btn-lg flex-1" href={`/receipt/${done.orderId}?print=1`} target="_blank" rel="noopener"><IconPrint width={20} height={20} aria-hidden="true" /> ใบเสร็จ</a>
          <button className="btn btn-brand btn-lg flex-[1.4]" onClick={onNext} autoFocus>ขายต่อ</button>
        </div>
      </div>
    </div>
  );
}

function PaySheet({ boothId, lines, bill, subtotal, shop, onClose, onSold, onFail }: {
  boothId: string; lines: { menuItemId: string; qty: number; picks: Pick[] }[]; subtotal: number; shop: ShopPay;
  bill: { key: string; name: string; qty: number; sum: number }[];
  onClose: () => void; onSold: (r: Done) => Promise<void>; onFail: () => Promise<void>;
}) {
  const [method, setMethod] = useState<Method>("CASH");
  const [receivedText, setReceivedText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [discountText, setDiscountText] = useState("");
  const [discountOpen, setDiscountOpen] = useState(false);
  // The on-screen keypad types into whichever of the two amount fields was touched last (received by default).
  const [focused, setFocused] = useState<"received" | "discount">("received");
  const target = discountOpen ? focused : "received";
  const activeRing = (f: "received" | "discount") => (discountOpen && target === f ? " !border-brand ring-2 ring-brand/40" : "");
  // One id per opening of this sheet: if the response is lost and the button is pressed again, the server returns the same sale.
  const [submissionId] = useState(() => crypto.randomUUID());

  const typedDiscount = parseBaht(discountText || "0") ?? 0;
  const discount = Math.min(typedDiscount, subtotal);
  const t = useMemo(
    () => calcTotals({ lines: [{ price: subtotal, qty: 1 }], discount, serviceBp: shop.serviceBp }),
    [subtotal, discount, shop],
  );
  const received = receivedText === "" ? null : parseBaht(receivedText);
  const short = method === "CASH" && (received === null ? t.total : received) < t.total;
  const change = method === "CASH" && received !== null ? received - t.total : 0;
  const payload = method === "PROMPTPAY" && shop.promptPayId ? promptPayPayload(shop.promptPayId, t.total) : null;

  function confirm() {
    setError(null);
    start(async () => {
      const r = await boothSaleAction({ boothId, submissionId, method, lines, ...(discount > 0 ? { discount } : {}), ...(method === "CASH" ? { received: received ?? t.total } : {}) });
      if (!r.ok) { setError(r.error); await onFail(); return; }
      await onSold({ orderId: r.orderId, queueLabel: r.queueLabel, total: r.total, change: r.change });
    });
  }

  return (
    <Sheet
      open
      onClose={() => !pending && onClose()}
      title="รับเงิน"
      wide={method === "CASH"}
      footer={
        <div className="space-y-2 md:mx-auto md:max-w-[35rem]">
          {error && <p role="alert" className="font-bold text-chili-deep">{error}</p>}
          <div className="flex items-stretch gap-3">
            {method === "CASH" && <p className="flex min-w-[6.5rem] max-w-[8rem] flex-col justify-center leading-tight" aria-live="polite">
              {received === null ? (
                <span className="text-sm text-ink-soft">ไม่กรอก = รับพอดี</span>
              ) : change >= 0 ? (
                <><span className="text-sm text-ink-soft">เงินทอน</span> <span className="num display text-2xl font-bold text-ok">฿{baht(change)}</span></>
              ) : (
                <span className="font-bold text-chili-deep">ยังขาดอีก ฿{baht(-change)}</span>
              )}
            </p>}
          <button className="btn btn-brand btn-lg min-w-0 flex-1 short:!min-h-11" onClick={confirm} disabled={pending || short}>
            {pending ? "กำลังบันทึก…" : method === "CASH" ? `รับเงิน ฿${baht(received ?? t.total)} แล้ว จบบิล` : `ยืนยันรับเงิน ฿${baht(t.total)}`}
          </button>
          </div>
        </div>
      }
    >
      <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-6 short:!block">
      <aside className="surface mb-3 hidden p-4 lg:block short:!hidden" aria-label="รายการในบิล">
        <p className="label !mb-2">บิลนี้ · {bill.reduce((n, b) => n + b.qty, 0)} ชิ้น</p>
        <ul className="divide-y divide-line text-sm">
          {bill.map((b) => (
            <li key={b.key} className="flex items-baseline justify-between gap-2 py-1.5"><span className="min-w-0">{b.qty}× {b.name}</span><span className="num shrink-0">฿{baht(b.sum)}</span></li>
          ))}
        </ul>
        {t.discount > 0 && <p className="num mt-2 flex justify-between text-sm text-ink-soft"><span>ส่วนลด</span><span>−฿{baht(t.discount)}</span></p>}
        <p className="num mt-2 flex justify-between border-t border-line pt-2 text-lg font-bold"><span>ต้องจ่าย</span><span>฿{baht(t.total)}</span></p>
      </aside>
      <div className="short:grid short:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] short:grid-rows-[auto_1fr] short:items-start short:gap-x-4">
      <div>
      <div className="flex items-center justify-between gap-3 md:block md:text-center">
        <div>
          <p className="text-sm font-semibold text-ink-faint">ยอดที่ต้องจ่าย</p>
          <p className="num display text-4xl font-bold leading-none md:text-[64px] short:md:!text-4xl">฿{baht(t.total)}</p>
        </div>
        <div className="text-right md:mt-3 md:text-center">
          <button type="button" className="btn btn-sm btn-quiet -mr-3 md:mr-0" aria-expanded={discountOpen} onClick={() => { setDiscountOpen((o) => !o); setFocused(discountOpen ? "received" : "discount"); }}>
            {discountOpen ? "ซ่อนส่วนลด" : t.discount > 0 ? "แก้ส่วนลด" : "ใส่ส่วนลด"}
          </button>
        </div>
      </div>

      <div className="mt-1.5 text-center md:mt-3">
        {t.discount > 0 && <p className={`num text-sm text-ink-soft ${discountOpen ? "max-md:hidden" : ""}`}>ลด ฿{baht(t.discount)} จาก ฿{baht(subtotal)}</p>}
        {typedDiscount > subtotal && <p role="alert" className="text-sm font-semibold text-chili-deep">ส่วนลดเกินยอดรายการ ระบบหักให้สูงสุด ฿{baht(subtotal)}</p>}
        {t.total === 0 && <p role="alert" className="text-sm font-semibold text-chili-deep">ยอดสุทธิ ฿0 — เท่ากับไม่คิดเงิน ตรวจให้แน่ใจก่อนกดยืนยัน</p>}
        {discountOpen && (
          <div className="mt-1 flex items-center gap-2 rounded-xl bg-paper-deep p-1.5 md:flex-wrap md:justify-center">
            <label className="flex shrink-0 items-center gap-2 text-sm" htmlFor="discount">
              ส่วนลด
              <input id="discount" className={`field num !min-h-11 !w-24 text-right${activeRing("discount")}`} inputMode="none" onFocus={() => setFocused("discount")} value={discountText} onChange={(e) => setDiscountText(e.target.value)} placeholder="0" />
            </label>
            <div className="hscroll flex min-w-0 flex-1 gap-2 overflow-x-auto md:flex-none md:flex-wrap md:overflow-visible" role="group" aria-label="ส่วนลดด่วน">
              {[500, 1000, 2000].map((v) => (
                <button key={v} type="button" className={`btn btn-sm num shrink-0 ${discount === v ? "btn-brand" : ""}`} onClick={() => setDiscountText(String(v / 100))}>−฿{baht(v)}</button>
              ))}
              <button type="button" className={`btn btn-sm num shrink-0 ${discount === Math.round(subtotal / 10) && discount > 0 ? "btn-brand" : ""}`} onClick={() => setDiscountText(String(Math.round(subtotal / 10) / 100))}>−10%</button>
              <button type="button" className="btn btn-sm btn-quiet shrink-0" onClick={() => setDiscountText("")}>ล้าง</button>
            </div>
          </div>
        )}
      </div>

      <fieldset className="mt-1.5 md:mt-5 short:!mt-2">
        <legend className="label max-md:sr-only short:sr-only">วิธีชำระเงิน</legend>
        <div className="seg !flex w-full">
          {METHODS.map((m) => (
            <label key={m.id} aria-pressed={method === m.id} className="relative flex-1 cursor-pointer justify-center text-center has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-[var(--color-focus)] md:!min-h-12">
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
          <input id="received" className={`field num !min-h-11 text-right text-3xl font-bold short:!text-2xl placeholder:font-normal placeholder:text-ink-faint/50 md:!min-h-14 short:!min-h-10${activeRing("received")}`} inputMode="none" onFocus={() => setFocused("received")} placeholder="รับมาเท่าไร" value={receivedText} onChange={(e) => setReceivedText(e.target.value)} />
          <div className={`mt-2 grid grid-cols-3 gap-2 short:hidden ${discountOpen ? "max-md:hidden" : ""}`} role="group" aria-label="รับมาเท่าไร">
            <button type="button" className={`btn num !min-h-11 font-semibold ${received === t.total ? "!border-ink !bg-ink !text-white" : "!bg-slip"}`} onClick={() => setReceivedText(String(t.total / 100))}>พอดี</button>
            {[2000, 5000, 10000, 50000, 100000].map((v) => (
              <button key={v} type="button" className="btn num !min-h-11 !bg-slip font-semibold" onClick={() => setReceivedText(String(((received ?? 0) + v) / 100))}>{baht(v)}</button>
            ))}
          </div>
          {method === "CASH" && received !== null && change >= 0 && (
            <div className="mt-3 rounded-2xl bg-herb-wash p-3 text-center short:hidden" aria-live="polite">
              <p className="text-sm text-herb">ทอน</p>
              <p className="num display text-3xl font-bold text-herb">฿{baht(change)}</p>
            </div>
          )}
          </div>
          <Keypad value={target === "discount" ? discountText : receivedText} onChange={target === "discount" ? setDiscountText : setReceivedText} allowDot={target === "discount"} />
        </div>
      )}

      {method === "PROMPTPAY" && (
        <div className="mt-5 text-center short:!mt-0 short:col-start-2 short:row-span-2 short:row-start-1">
          {payload ? (
            <>
              <div className="mx-auto w-fit rounded-lg border border-line bg-white p-3 short:p-2">
                <QrSvg text={payload} label={`QR พร้อมเพย์ ยอด ${baht(t.total)} บาท`} className="h-64 w-64 short:h-40 short:w-40 [&>svg]:h-full [&>svg]:w-full" />
              </div>
              <p className="mt-2 text-sm text-ink-faint">ให้ลูกค้าสแกน ดูว่าเงินเข้าแล้วค่อยกดยืนยัน</p>
            </>
          ) : (
            <p className="rounded-lg bg-mustard-wash px-3 py-2 text-sm">ยังไม่ได้ตั้งเลขพร้อมเพย์ที่ “ตั้งค่าร้าน” — รับโอนด้วยวิธีอื่นแล้วกดยืนยันได้เลย</p>
          )}
        </div>
      )}
      </div>
      </div>
    </Sheet>
  );
}

/** Pick the options of one item, then add it to the cart. */
function OptionSheet({ name, price, groups, onClose, onAdd }: {
  name: string; price: number; groups: OptionGroup[]; onClose: () => void; onAdd: (picks: Pick[]) => void;
}) {
  const [picks, setPicks] = useState<Pick[]>([]);
  const has = (g: string, c: string) => picks.some((p) => p.group === g && p.choice === c);
  const toggle = (g: OptionGroup, c: string) => setPicks((cur) => {
    if (cur.some((p) => p.group === g.name && p.choice === c)) return cur.filter((p) => !(p.group === g.name && p.choice === c));
    return g.multi ? [...cur, { group: g.name, choice: c }] : [...cur.filter((p) => p.group !== g.name), { group: g.name, choice: c }];
  });
  let result: { delta: number; label: string } | null = null;
  let problem = "";
  try { result = resolvePicks(groups, picks); } catch (e) { problem = e instanceof Error ? e.message : ""; }
  const total = Math.max(0, price + (result?.delta ?? 0));

  return (
    <Sheet
      open
      onClose={onClose}
      title={name}
      footer={
        <div className="space-y-2">
          {problem && <p className="text-sm font-medium text-ink-soft" aria-live="polite">{problem}</p>}
          <button className="btn btn-brand btn-lg w-full justify-between" disabled={!result} onClick={() => onAdd(picks)}>
            <span>เพิ่มลงตะกร้า</span><span className="num">฿{baht(total)}</span>
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {groups.map((g) => (
          <fieldset key={g.name}>
            <legend className="label">{g.name} <span className="font-normal text-ink-faint">{g.required ? "· ต้องเลือก" : g.multi ? "· เลือกได้หลายอย่าง" : "· ไม่บังคับ"}</span></legend>
            <div className="flex flex-wrap gap-2">
              {g.choices.map((c) => {
                const on = has(g.name, c.name);
                return (
                  <button key={c.name} type="button" aria-pressed={on} onClick={() => toggle(g, c.name)} className={`btn btn-lg ${on ? "btn-brand" : ""}`}>
                    {c.name}{c.delta !== 0 && <span className="num ml-1 text-sm opacity-80">{c.delta > 0 ? "+" : "−"}{baht(Math.abs(c.delta))}</span>}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>
    </Sheet>
  );
}
