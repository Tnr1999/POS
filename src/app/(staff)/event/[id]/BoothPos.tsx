"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useNow } from "@/lib/useNow";
import { QrSvg } from "@/components/QrSvg";
import { Sheet } from "@/components/Sheet";
import { Stepper } from "@/components/Stepper";
import { OnlineBanner } from "@/components/OnlineBanner";
import { BoothTint } from "@/components/BoothTint";
import { IconCheck, IconPlus, IconPrint, IconSearch } from "@/components/icons";
import { baht, parseBaht } from "@/lib/money";
import { resolvePicks, type OptionGroup, type Pick } from "@/lib/options";
import { promptPayPayload } from "@/lib/promptpay";
import { isLow } from "@/lib/stock";
import { clock } from "@/lib/time";
import { calcTotals } from "@/lib/totals";
import { useLive } from "@/lib/useLive";
import { boothStyle } from "@/lib/boothColor";
import type { BoothData } from "@/server/booth";
import { cashShortcuts, type ShopPay } from "../../shop/CheckoutSheet";
import { boothSaleAction, signOutStaffAction, voidBoothAction } from "../actions";
import { StaffGate, VoidSheet, type Person } from "./StaffGate";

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

export type Identity = { enabled: boolean; who: Person | null; people: Person[] };

export function BoothPos({ initial, shop, identity }: { initial: Initial; shop: ShopPay; identity: Identity }) {
  const { data, stale, refresh } = useLive<Initial>(`/api/live/booth/${initial.booth.id}`, initial, 3000);
  const [cart, setCart] = useState<Cart>({});
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const now = useNow(15000);
  const [paying, setPaying] = useState<number | null>(null); // a counter: each open is a fresh sheet and a fresh submission id
  const [phoneCart, setPhoneCart] = useState(false);
  const [bills, setBills] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [cleared, setCleared] = useState<Cart | null>(null); // the cart just cleared, so one tap brings it back
  const [choosing, setChoosing] = useState<string | null>(null); // item whose options are being picked
  const [who, setWho] = useState<Person | null>(identity.who);
  const [voiding, setVoiding] = useState<{ id: string; label: string; total: number } | null>(null);

  const byId = useMemo(() => new Map(data.items.map((i) => [i.id, i])), [data.items]);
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
      {identity.enabled && !who && <StaffGate people={identity.people} onSignedIn={setWho} />}
      <OnlineBanner stale={stale} />
      <BoothTint prefix={data.booth.prefix} />
      <div className="md:grid md:grid-cols-[1fr_24rem]" style={boothStyle(data.booth.prefix)}>
        <section className="min-w-0 px-3 pb-40 pt-4 md:px-5 md:pb-8">
          <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="display bg-booth grid h-12 w-12 shrink-0 place-items-center rounded-xl text-2xl font-bold" aria-hidden="true">{data.booth.prefix}</span>
              <div className="min-w-0">
                <h1 className="truncate text-xl font-semibold leading-tight md:text-2xl">{data.booth.name}</h1>
                <p className="num text-sm text-ink-faint" suppressHydrationWarning>{shopClock(now)}</p>
              </div>
              <Link href="/event" className="btn btn-sm">เปลี่ยนบูธ</Link>
            </div>
            {identity.enabled && who && (
              <p className="flex items-center gap-2 text-sm text-ink-soft">
                ผู้ขาย: <strong className="text-ink">{who.name}</strong>
                <button className="btn btn-sm" onClick={async () => { await signOutStaffAction(); setWho(null); setCart({}); }}>เปลี่ยน</button>
              </p>
            )}
            <div className="ml-auto text-right">
              <p className="text-sm text-ink-faint">ยอดขายวันนี้ · <span className="num">{data.today.bills}</span> บิล</p>
              <p className="num display text-3xl font-bold leading-tight">฿{baht(data.today.total)}</p>
            </div>
          </header>

          <div className="seg mt-5" role="group" aria-label="มุมมอง">
            <span aria-pressed="true">ขาย</span>
            <Link href={`/event/${data.booth.id}/summary`}>สรุปยอดวันนี้</Link>
          </div>

          {lowItems.length > 0 && (
            <p role="status" className="mt-3 rounded-xl bg-chili-wash px-4 py-2.5 text-sm font-medium text-chili-deep">
              ของใกล้หมด: {lowItems.map((i) => `${i.name} ${i.stock <= 0 ? "(หมดแล้ว)" : `(เหลือ ${i.stock})`}`).join(" · ")}
            </p>
          )}

          <div className="mt-3 flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <IconSearch width={20} height={20} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-faint" />
              <input className="field !pl-12" type="search" placeholder="ค้นหาเมนู…" aria-label="ค้นหาเมนู" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <button className="btn shrink-0" onClick={() => setBills(true)}>บิลล่าสุด</button>
          </div>

          {data.categories.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="หมวดหมู่">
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
            <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {shown.map((it) => {
                const out = it.trackStock && it.stock <= 0;
                const n = inCart(it.id);
                const maxed = it.trackStock && n >= it.stock;
                return (
                  <li key={it.id}>
                    <button
                      className={`group relative flex h-full w-full flex-col overflow-hidden rounded-2xl bg-slip text-left transition-[transform,box-shadow] duration-150 ease-out active:scale-[.97] disabled:cursor-not-allowed ${n > 0 ? "shadow-[0_0_0_3px_var(--color-brand)]" : "shadow-[0_0_0_1px_var(--color-line)] hover:shadow-[0_0_0_1px_var(--color-bd)]"}`}
                      onClick={() => add(it.id)}
                      disabled={out || maxed}
                      aria-label={`เพิ่ม ${it.name} ราคา ${baht(it.price)} บาท${n > 0 ? ` ในตะกร้า ${n}` : ""}${out ? " หมดแล้ว" : ""}`}
                    >
                      <span className={`tile-booth relative block aspect-[4/3] w-full overflow-hidden ${out ? "opacity-50 grayscale" : ""}`}>
                        {it.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={it.imageUrl} alt="" loading="lazy" width={320} height={240} className="h-full w-full object-cover" />
                        ) : (
                          <span className="display text-booth grid h-full w-full place-items-center text-6xl font-semibold leading-none" aria-hidden="true">{Array.from(it.name)[0]}</span>
                        )}
                        {n > 0 && <span className="num absolute right-2 top-2 grid h-9 min-w-9 place-items-center rounded-full bg-accent px-2.5 text-lg font-bold text-white" aria-hidden="true">{n}</span>}
                        {it.trackStock && (
                          <span className={`num absolute bottom-2 left-2 rounded-full px-2.5 py-0.5 text-xs font-semibold ${out ? "bg-ink text-paper" : isLow(it.stock) ? "bg-chili-wash text-chili-deep" : "bg-slip/90 text-ink-soft"}`}>{out ? "หมดแล้ว" : `เหลือ ${it.stock}`}</span>
                        )}
                      </span>
                      <span className="flex flex-1 flex-col gap-2 p-3">
                        <span className="line-clamp-2 block text-base font-medium leading-snug">{it.name}</span>
                        {it.options.length > 0 && <span className="-mt-1 block text-xs font-medium text-ink-faint">เลือกตัวเลือกได้</span>}
                        <span className="mt-auto flex items-center justify-between gap-2">
                          <span className="num display text-xl font-bold leading-none">฿{baht(it.price)}</span>
                          <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand text-onbrand transition-colors group-hover:bg-brand-deep group-disabled:opacity-40"><IconPlus width={22} height={22} /></span>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* tablet / desktop: the cart sits beside the menu */}
        <aside className="no-print sticky top-0 hidden h-dvh p-4 pl-0 md:flex" aria-label="ตะกร้า"><div className="receipt flex min-h-0 flex-1 flex-col">{cartBody}</div></aside>
      </div>

      {/* phone: a bar above the bottom nav, opens the cart */}
      <div className="no-print fixed inset-x-0 bottom-[4.5rem] z-30 border-t border-line bg-slip px-3 py-2 md:hidden">
        <button className="btn btn-pay btn-lg w-full justify-between" onClick={() => setPhoneCart(true)} disabled={count === 0}>
          <span>{count === 0 ? "ยังไม่ได้เลือก" : `ตะกร้า ${count} ชิ้น`}</span>
          <span className="num">฿{baht(totals.total)}</span>
        </button>
      </div>
      <Sheet open={phoneCart} onClose={() => setPhoneCart(false)} title="ตะกร้า">
        <div className="-mx-4 -my-4 flex min-h-[50vh] flex-col">{cartBody}</div>
      </Sheet>

      {paying !== null && (
        <PaySheet
          key={paying}
          boothId={data.booth.id}
          lines={lines.map((l) => ({ menuItemId: l.item.id, qty: l.qty, picks: l.picks }))}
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
      <div className="flex items-start justify-between gap-2 border-t-[6px] border-[var(--color-booth)] px-5 pb-3 pt-4">
        <div>
          <p className="text-sm text-ink-faint">ออเดอร์ใหม่ · คิวถัดไป</p>
          <h2 className="num display text-booth text-5xl font-bold leading-none">{nextQueue}</h2>
        </div>
        {count > 0 && <button className="btn btn-sm btn-quiet -mr-2 text-ink-soft" onClick={onClear}>ล้างตะกร้า</button>}
      </div>
      <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto border-t border-line px-5" aria-live="polite">
        {lines.length === 0 && (
          <li className="py-10 text-center text-ink-faint">
            {undo ? (
              <>ล้างตะกร้าแล้ว <button className="btn btn-sm ml-1" onClick={undo}>เอากลับคืน</button></>
            ) : "แตะเมนูเพื่อเพิ่มลงออเดอร์"}
          </li>
        )}
        {lines.map(({ key, item, label, unit, qty }) => (
          <li key={key} className="flex items-center gap-3 py-3">
            <span className="min-w-0 flex-1">
              <span className="block font-medium leading-tight">{item.name}</span>
              {label && <span className="block text-sm leading-snug text-ink-soft">{label}</span>}
              <span className="num text-sm text-ink-faint">฿{baht(unit)} × {qty} = <span className="font-semibold text-ink">฿{baht(unit * qty)}</span></span>
            </span>
            <Stepper value={qty} onChange={(n) => onQty(key, n)} max={item.trackStock ? item.stock : 99} label={label ? `${item.name} ${label}` : item.name} />
          </li>
        ))}
      </ul>
      <div className="border-t border-line bg-paper px-5 pb-5 pt-4">
        <dl className="num space-y-1 text-sm text-ink-soft">
          <div className="flex justify-between"><dt>รวมย่อย · {count} ชิ้น</dt><dd>฿{baht(totals.subtotal)}</dd></div>
          {totals.serviceAmount > 0 && <div className="flex justify-between"><dt>ค่าบริการ {pct(shop.serviceBp)}%</dt><dd>฿{baht(totals.serviceAmount)}</dd></div>}
        </dl>
        <div className="mb-4 mt-2 flex items-baseline justify-between">
          <span className="font-semibold">ยอดสุทธิ</span>
          <span className="num display text-5xl font-bold leading-none">฿{baht(totals.total)}</span>
        </div>
        <button className="btn btn-pay btn-lg !min-h-16 w-full !text-xl" onClick={onPay} disabled={count === 0}>{count === 0 ? "ยังไม่มีรายการ" : `รับเงิน ฿${baht(totals.total)}`}</button>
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
          <button className="btn btn-ink btn-lg flex-[1.4]" onClick={onNext} autoFocus>ขายต่อ</button>
        </div>
      </div>
    </div>
  );
}

function PaySheet({ boothId, lines, subtotal, shop, onClose, onSold, onFail }: {
  boothId: string; lines: { menuItemId: string; qty: number; picks: Pick[] }[]; subtotal: number; shop: ShopPay;
  onClose: () => void; onSold: (r: Done) => Promise<void>; onFail: () => Promise<void>;
}) {
  const [method, setMethod] = useState<Method>("CASH");
  const [receivedText, setReceivedText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [discountText, setDiscountText] = useState("");
  const [discountOpen, setDiscountOpen] = useState(false);
  // One id per opening of this sheet: if the response is lost and the button is pressed again, the server returns the same sale.
  const [submissionId] = useState(() => crypto.randomUUID());

  const discount = Math.min(parseBaht(discountText || "0") ?? 0, subtotal);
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
        <div className="space-y-2">
          {error && <p role="alert" className="font-bold text-chili-deep">{error}</p>}
          <button className="btn btn-pay btn-lg w-full" onClick={confirm} disabled={pending || short}>
            {pending ? "กำลังบันทึก…" : `ยืนยันรับเงิน ฿${baht(t.total)}`}
          </button>
        </div>
      }
    >
      <div className="text-center">
        <p className="text-sm font-semibold text-ink-faint">ยอดที่ต้องจ่าย</p>
        <p className="num display text-[64px] font-bold leading-none">฿{baht(t.total)}</p>
      </div>

      <div className="mt-3 text-center">
        {t.discount > 0 && <p className="num text-sm text-ink-soft">ลด ฿{baht(t.discount)} จาก ฿{baht(subtotal)}</p>}
        <button type="button" className="btn btn-sm btn-quiet" aria-expanded={discountOpen} onClick={() => setDiscountOpen((o) => !o)}>
          {discountOpen ? "ซ่อนส่วนลด" : t.discount > 0 ? "แก้ส่วนลด" : "ใส่ส่วนลด"}
        </button>
        {discountOpen && (
          <div className="mt-2 rounded-xl bg-paper-deep p-3">
            <div className="flex flex-wrap justify-center gap-2" role="group" aria-label="ส่วนลดด่วน">
              {[500, 1000, 2000].map((v) => (
                <button key={v} type="button" className={`btn btn-sm num ${discount === v ? "btn-ink" : ""}`} onClick={() => setDiscountText(String(v / 100))}>−฿{baht(v)}</button>
              ))}
              <button type="button" className={`btn btn-sm num ${discount === Math.round(subtotal / 10) && discount > 0 ? "btn-ink" : ""}`} onClick={() => setDiscountText(String(Math.round(subtotal / 10) / 100))}>−10%</button>
              <button type="button" className="btn btn-sm btn-quiet" onClick={() => setDiscountText("")}>ล้าง</button>
            </div>
            <label className="mt-2 flex items-center justify-center gap-2 text-sm" htmlFor="discount">
              ส่วนลด (บาท)
              <input id="discount" className="field num !min-h-11 !w-28 text-right" inputMode="decimal" value={discountText} onChange={(e) => setDiscountText(e.target.value)} placeholder="0" />
            </label>
          </div>
        )}
      </div>

      <fieldset className="mt-5">
        <legend className="label">วิธีชำระเงิน</legend>
        <div className="grid grid-cols-2 gap-2">
          {METHODS.map((m) => (
            <label key={m.id} className={`btn btn-lg cursor-pointer text-center leading-tight has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-[var(--color-focus)] ${method === m.id ? "btn-ink" : ""}`}>
              <input type="radio" name="method" value={m.id} checked={method === m.id} onChange={() => setMethod(m.id)} className="sr-only" />
              {m.label}
            </label>
          ))}
        </div>
      </fieldset>

      {method === "CASH" && (
        <div className="mt-5 md:grid md:grid-cols-[1fr_20rem] md:items-start md:gap-6">
          <div>
          <label htmlFor="received" className="label">รับเงินมา (บาท)</label>
          <input id="received" className="field num !min-h-14 text-right text-3xl font-bold" inputMode="decimal" placeholder={baht(t.total)} value={receivedText} onChange={(e) => setReceivedText(e.target.value)} />
          <div className="mt-2 grid grid-cols-4 gap-2">
            {cashShortcuts(t.total).slice(0, 4).map((v) => (
              <button key={v} type="button" className="btn num font-semibold" onClick={() => setReceivedText(String(v / 100))}>{v === t.total ? "พอดี" : `฿${baht(v)}`}</button>
            ))}
          </div>
          <p className="mt-3 text-lg" aria-live="polite">
            {received === null ? null : change >= 0 ? (
              <>เงินทอน <span className="num display text-4xl font-bold text-ok">฿{baht(change)}</span></>
            ) : (
              <span className="font-bold text-chili-deep">ยังขาดอีก ฿{baht(-change)}</span>
            )}
          </p>
          </div>
          <Keypad value={receivedText} onChange={setReceivedText} />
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
          <button className="btn btn-pay btn-lg w-full justify-between" disabled={!result} onClick={() => onAdd(picks)}>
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
                  <button key={c.name} type="button" aria-pressed={on} onClick={() => toggle(g, c.name)} className={`btn btn-lg ${on ? "btn-ink" : ""}`}>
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

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "⌫"] as const;
/** On-screen number pad, so cash can be keyed in without the phone keyboard covering the sheet. */
function Keypad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const press = (k: (typeof KEYS)[number]) => {
    if (k === "⌫") return onChange(value.slice(0, -1));
    const next = (value === "0" ? "" : value) + k;
    if (/^0+$/.test(next) || next.replace(/\D/g, "").length > 7) return;
    onChange(next);
  };
  return (
    <div className="mt-3 grid grid-cols-2 gap-2 md:mt-0" aria-label="แป้นตัวเลข">
      {KEYS.map((k) => (
        <button key={k} type="button" className="btn num !min-h-14 text-2xl font-semibold" onClick={() => press(k)} aria-label={k === "⌫" ? "ลบ" : k}>{k}</button>
      ))}
    </div>
  );
}
