"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useNow } from "@/lib/useNow";
import { QrSvg } from "@/components/QrSvg";
import { Keypad } from "@/components/Keypad";
import { Sheet } from "@/components/Sheet";
import { Stepper } from "@/components/Stepper";
import { OnlineBanner, useOnline } from "@/components/OnlineBanner";
import { CategoryTiles } from "@/components/pos/MenuCard";
import { BoothTile } from "@/components/pos/BoothTile";
import { BoothTint } from "@/components/BoothTint";
import { IconBag, IconCheck, IconPrint, IconSearch } from "@/components/icons";
import { baht, parseBaht } from "@/lib/money";
import { resolvePicks, type OptionGroup, type Pick } from "@/lib/options";
import { promptPayPayload } from "@/lib/promptpay";
import { isLow } from "@/lib/stock";
import { clock } from "@/lib/time";
import { calcTotals } from "@/lib/totals";
import { useLive } from "@/lib/useLive";
import { MAX_CASH_RECEIVED } from "@/lib/cashLimit";
import { DEVICE_NUMBERS, pendingQty, withTimeout, type OfflineSale } from "@/lib/boothOffline";
import { useOfflineSales } from "./useOfflineSales";
import { OfflineBar } from "./OfflineBar";
import { boothStyle } from "@/lib/boothColor";
import { rememberBooth } from "@/lib/lastBooth";
import type { BoothData } from "@/server/booth";
import { ChangeBreakdown, METHODS, NOTES, NOTE_BG, type ShopPay } from "../../shop/CheckoutSheet";
import { SplitPay, remainingOf, type SplitPart } from "@/components/pos/SplitPay";
import { logoutAction } from "@/app/login/actions";
import { boothSaleAction, voidBoothAction } from "../actions";
import { VoidSheet } from "./VoidSheet";

type Initial = BoothData & { v: string };
type Method = "CASH" | "PROMPTPAY";
const METHOD_LABEL = { CASH: "เงินสด", PROMPTPAY: "โอน", CARD: "บัตร", SPLIT: "แบ่งจ่าย" } as const; // CARD: bills paid before card was removed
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
type Done = { orderId: string; queueLabel: string; total: number; change: number; /** how it was paid: one entry per method, so the done screen can say cash or transfer */ paid: { method: "CASH" | "PROMPTPAY"; amount: number }[]; /** saved on this device only, not sent yet */ offline?: boolean; /** the frozen bill, for the wide done screen */ bill?: { key: string; name: string; qty: number; sum: number }[] };

/** A slim answer ("menuSame") leaves the menu out and sends only each item's stock: put the held menu back and apply the new stock. */
function mergeBooth(prev: Initial, next: Initial): Initial {
  const slim = next as Initial & { menuSame?: boolean; stock?: Record<string, number> };
  if (!slim.menuSame || !slim.stock) return next;
  const stock = slim.stock;
  return { ...next, categories: prev.categories, items: prev.items.map((i) => ({ ...i, stock: stock[i.id] ?? i.stock })) };
}

export function BoothPos({ initial, shop, sellerName, staffDeviceNo, takenDeviceNos }: { initial: Initial; shop: ShopPay; sellerName: string | null; /** the signed-in seller's own number (set by the owner), if any */ staffDeviceNo: number | null; /** numbers held by sellers: a device without a seller must not pick one of these */ takenDeviceNos: number[] }) {
  const flushRef = useRef<() => Promise<void>>(undefined);
  const { data: live, stale, refresh } = useLive<Initial>(`/api/live/booth/${initial.booth.id}`, initial, 3000, mergeBooth, () => flushRef.current?.());
  const offline = useOfflineSales(initial.booth.id, () => { void refresh(); }, staffDeviceNo);
  useEffect(() => { flushRef.current = offline.flush; });
  // Sales saved offline on this device are not in the server's stock yet: take them off everywhere on screen, so one device can't sell the same unit twice.
  const data = useMemo(() => {
    const parked = pendingQty(offline.queue);
    return parked.size === 0 ? live : { ...live, items: live.items.map((i) => (i.trackStock && parked.has(i.id) ? { ...i, stock: Math.max(0, i.stock - (parked.get(i.id) ?? 0)) } : i)) };
  }, [live, offline.queue]);
  // this device now "belongs" to this booth: the picker and the summary tab jump straight back here
  useEffect(() => { rememberBooth({ id: initial.booth.id, name: initial.booth.name }); }, [initial.booth.id, initial.booth.name]);
  const [cart, setCart] = useState<Cart>({});
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const now = useNow();
  const [paying, setPaying] = useState<number | null>(null); // a counter: each open is a fresh sheet and a fresh submission id
  const [payMode, setPayMode] = useState<"CASH" | "PROMPTPAY" | "SPLIT">("CASH");
  // The bill is frozen when the pay sheet opens: later stock changes can't change the amount under the cashier's hands.
  const [snap, setSnap] = useState<{ lines: { menuItemId: string; qty: number; picks: Pick[]; unit: number }[]; bill: { key: string; name: string; qty: number; sum: number }[]; subtotal: number } | null>(null);
  const [phoneCart, setPhoneCart] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const [hi, setHi] = useState(-1); // highlighted search result (arrow keys); Enter adds it
  const [bills, setBills] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [cleared, setCleared] = useState<Cart | null>(null); // the cart just cleared, so one tap brings it back
  const [choosing, setChoosing] = useState<string | null>(null); // item whose options are being picked
  const [voiding, setVoiding] = useState<{ id: string; label: string; total: number } | null>(null);

  const byId = useMemo(() => new Map(data.items.map((i) => [i.id, i])), [data.items]);
  const boothCatCounts = useMemo(() => { const m: Record<string, number> = {}; for (const i of data.items) if (i.categoryId) m[i.categoryId] = (m[i.categoryId] ?? 0) + 1; return m; }, [data.items]);
  // Quantities are NOT silently lowered when stock drops: a line that no longer fits stays as typed and is flagged, and paying is blocked until staff fix the cart.
  // A line whose options no longer fit the item is dropped.
  const left = new Map(data.items.map((i) => [i.id, i.trackStock ? Math.max(0, i.stock) : Infinity]));
  const shortages: { key: string; name: string; left: number }[] = [];
  const lines = Object.entries(cart).flatMap(([key, l]) => {
    const item = byId.get(l.itemId);
    if (!item || l.qty <= 0) return [];
    let opt: { delta: number; label: string };
    try { opt = resolvePicks(item.options, l.picks); } catch { return []; }
    const avail = left.get(item.id) ?? 0;
    if (l.qty > avail) shortages.push({ key, name: item.name, left: Number.isFinite(avail) ? avail : 0 });
    left.set(item.id, avail - Math.min(l.qty, avail));
    return [{ key, item, picks: l.picks, label: opt.label, unit: Math.max(0, item.price + opt.delta), qty: l.qty }];
  });
  const openPay = (m: "CASH" | "PROMPTPAY" | "SPLIT" = "CASH") => {
    if (lines.length === 0 || shortages.length > 0) return;
    setSnap({
      lines: lines.map((l) => ({ menuItemId: l.item.id, qty: l.qty, picks: l.picks, unit: l.unit })),
      bill: lines.map((l) => ({ key: l.key, name: l.item.name + (l.label ? ` · ${l.label}` : ""), qty: l.qty, sum: l.unit * l.qty })),
      subtotal: lines.reduce((n, l) => n + l.unit * l.qty, 0),
    });
    setPayMode(m); setPaying((n) => (n ?? 0) + 1);
  };
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const totals = calcTotals({ lines: lines.map((l) => ({ price: l.unit, qty: l.qty })), serviceBp: shop.serviceBp });
  // What the frozen bill needs against the shelf and the price list right now (checked while the pay sheet is open): stock short, or a price changed.
  const snapIssues: string[] = snap ? [
    ...[...snap.lines.reduce((m, l) => m.set(l.menuItemId, (m.get(l.menuItemId) ?? 0) + l.qty), new Map<string, number>())].flatMap(([id, need]) => { const it = byId.get(id); return it && it.trackStock && need > Math.max(0, it.stock) ? [`${it.name} เหลือ ${Math.max(0, it.stock)}`] : []; }),
    ...snap.lines.flatMap((l) => {
      const it = byId.get(l.menuItemId);
      if (!it) return [`${l.menuItemId.slice(0, 4)}… ไม่มีในเมนูแล้ว`];
      let now: number;
      try { now = Math.max(0, it.price + resolvePicks(it.options, l.picks).delta); } catch { return [`${it.name} ตัวเลือกเปลี่ยน`]; }
      return now !== l.unit ? [`${it.name} ราคาเปลี่ยนเป็น ฿${baht(now)}`] : [];
    }),
  ] : [];

  // Desktop keyboard: "/" search, F1 cash, F2 transfer, F3 split, P receipt on the done screen. Ignored while typing in a field or while a sheet is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      if (done) {
        if (e.code === "KeyP" && !e.repeat && !e.isComposing && !typing && !done.offline) { window.open(`/receipt/${done.orderId}?print=1`, "_blank", "noopener"); e.preventDefault(); }
        return;
      }
      if (paying !== null || phoneCart || bills || choosing || voiding) return;
      // F-keys work even while typing in search; "/" is matched by physical key so it also works on a Thai keyboard layout
      if (e.key === "F1" || e.key === "F2" || e.key === "F3") {
        e.preventDefault();
        if (e.repeat || count === 0) return;
        openPay(e.key === "F1" ? "CASH" : e.key === "F2" ? "PROMPTPAY" : "SPLIT");
        return;
      }
      if (e.code === "Slash" && !e.shiftKey && !typing) { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const needle = q.trim().toLowerCase();
  const lowItems = data.items.filter((i) => i.trackStock && isLow(i.stock)).sort((a, b) => a.stock - b.stock);
  const shown = data.items.filter((i) => (cat === "all" || i.categoryId === cat) && (!needle || i.name.toLowerCase().includes(needle)));
  const selectable = shown.filter((i) => !(i.trackStock && i.stock <= 0));
  const addLine = (itemId: string, picks: Pick[]) => {
    setCleared(null);
    const key = lineKey(itemId, picks);
    setCart((c) => ({ ...c, [key]: { itemId, picks, qty: (c[key]?.qty ?? 0) + 1 } }));
  };
  const add = (id: string) => { if ((byId.get(id)?.options.length ?? 0) > 0) setChoosing(id); else addLine(id, []); };
  const setQty = (key: string, n: number) => setCart((c) => (c[key] ? { ...c, [key]: { ...c[key], qty: Math.max(0, n) } } : c));
  const inCart = (id: string) => lines.filter((l) => l.item.id === id).reduce((s, l) => s + l.qty, 0);

  const cartBody = (
    <CartBody lines={lines} totals={totals} shop={shop} nextQueue={data.nextQueue} count={count} onQty={setQty} onClear={() => { setCleared(cart); setCart({}); }} undo={cleared ? () => { setCart(cleared); setCleared(null); } : undefined} onPay={(m) => { setPhoneCart(false); openPay(m); }} recent={data.recent} shortages={shortages} />
  );

  return (
    <>
      {offline.online && <OnlineBanner stale={stale} />}
      <OfflineBar online={offline.online} syncing={offline.syncing} queue={offline.queue} synced={offline.synced} onRetry={offline.retry} deviceNo={offline.deviceNo} onDevice={offline.setDeviceNo} locked={staffDeviceNo !== null} taken={takenDeviceNos} onAck={offline.acknowledge} />
      <BoothTint prefix={data.booth.prefix} />
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_min(21.25rem,40vw)] 2xl:grid-cols-[minmax(0,1fr)_clamp(340px,22vw,420px)]" style={boothStyle(data.booth.prefix)}>
        <section className="flex min-w-0 flex-col px-4 pb-[calc(var(--nav-h)+6rem)] pt-3 lg:min-h-dvh lg:px-6 lg:pb-0 short:pb-24 short:pt-2">
          <div className="mt-1 lg:flex lg:items-start lg:gap-3">
          <header className="lg:max-w-[13rem] lg:shrink-0 xl:max-w-[24rem]">
            <div className="flex items-center gap-2">
              <h1 className="min-w-0 truncate text-xl font-semibold leading-[1.45] lg:sr-only">{data.booth.name}</h1>
              <Link href="/event?pick=1" className="btn btn-sm shrink-0 !rounded-full !px-3 lg:!min-h-14 lg:min-w-0 lg:max-w-[22.5rem] lg:!justify-start lg:!rounded-2xl lg:!bg-paper-deep lg:!px-4 lg:!shadow-none" aria-label={`บูธ ${data.booth.name} เปลี่ยนบูธ`}><span className="bg-booth num grid h-6 min-w-6 place-items-center rounded px-1 text-sm font-bold lg:hidden" aria-hidden="true">{data.booth.prefix}</span><span className="lg:hidden">เปลี่ยน ▾</span><span className="hidden min-w-0 items-center gap-2.5 lg:flex"><i className="bg-booth h-2.5 w-2.5 shrink-0 rounded-full" aria-hidden="true" /><span className="truncate font-semibold">{data.booth.name}</span><span aria-hidden="true">▾</span></span></Link>
              <p className="ml-auto shrink-0 text-right leading-tight lg:hidden"><span className="block text-xs text-ink-soft">{offline.online ? "คิวถัดไป" : "คิวถัดไป (เก่า)"}</span><span className="num display block text-2xl font-bold">{data.nextQueue}</span></p>
            </div>
            <div className="num flex flex-wrap items-center gap-x-3 text-[0.8125rem] leading-5 text-ink-soft" suppressHydrationWarning>
              <span className="max-sm:hidden">{shopClock(now)}</span>
              <span className="whitespace-nowrap">ยอดวันนี้ <strong className="text-ink">฿{baht(data.today.total)}</strong> · {data.today.bills} บิล</span>
              {sellerName && (
                <span className="inline-flex items-center gap-2">ผู้ขาย: <strong className="text-ink">{sellerName}</strong>{offline.deviceNo !== null && <span className="rounded-md bg-paper-deep px-1.5 text-xs font-semibold">เครื่อง {offline.deviceNo}</span>}
                  <form action={logoutAction}><button className="btn btn-sm">เปลี่ยนคน</button></form></span>
              )}
            </div>
          </header>
          <div className="mt-3 flex flex-wrap items-center gap-2 lg:mt-0 lg:min-w-0 lg:flex-1 lg:flex-nowrap lg:pt-0">
            <div className="relative min-w-0 flex-1 basis-36">
              <IconSearch width={20} height={20} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-faint" />
              <input className="field !rounded-[14px] !border-line !pl-12 lg:!pr-12" ref={searchRef} type="search" placeholder="ค้นหาเมนู…" aria-label="ค้นหาเมนู" value={q} onChange={(e) => { setQ(e.target.value); setHi(-1); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const n = selectable.length; if (n) setHi((h) => (e.key === "ArrowDown" ? (h + 1) % n : (h <= 0 ? n - 1 : h - 1))); return; }
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (e.repeat || e.nativeEvent.isComposing || !needle) return; // empty box does nothing; holding Enter or a Thai IME confirm doesn't add
                    const pick = hi >= 0 ? selectable[hi] : selectable.length === 1 ? selectable[0] : undefined;
                    if (window.matchMedia("(pointer: coarse)").matches) { searchRef.current?.blur(); return; } // touch screens: just close the keyboard
                    if (pick) { add(pick.id); setQ(""); setHi(-1); }
                  } else if (e.key === "Escape" && q) { e.preventDefault(); setQ(""); setHi(-1); }
                }} />
              <kbd aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md bg-paper-deep px-2 py-0.5 text-xs font-semibold text-ink-faint lg:block">/</kbd>
            </div>
            <button className="btn shrink-0" onClick={() => setBills(true)}>บิลล่าสุด</button>
          </div>
          </div>
          {lowItems.length > 0 && (
            <p role="status" className="mt-3 rounded-xl bg-chili-wash px-4 py-2.5 text-sm font-medium text-chili-deep">
              ของใกล้หมด: {lowItems.map((i) => `${i.name} ${i.stock <= 0 ? "(หมดแล้ว)" : `(เหลือ ${i.stock})`}`).join(" · ")}
            </p>
          )}


          {data.categories.length > 1 && <div className="mt-2"><CategoryTiles categories={data.categories} value={cat} onChange={setCat} emptyCheck={boothCatCounts} /></div>}

          {data.items.length === 0 ? (
            <p className="card mt-8 border-dashed px-4 py-10 text-center text-ink-faint">
              บูธนี้ยังไม่มีเมนู ให้เจ้าของร้านไปที่ จัดการ → เมนู แล้วเลือก “ขายที่” เป็นบูธนี้
            </p>
          ) : shown.length === 0 ? (
            <p className="mt-8 text-center text-ink-faint">ไม่พบเมนูที่ค้นหา</p>
          ) : (
            <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-[repeat(auto-fill,minmax(11.25rem,1fr))]">
              {shown.map((it) => {
                const n = inCart(it.id);
                return (
                  <li key={it.id} className={hi >= 0 && selectable[hi]?.id === it.id ? "rounded-[18px] ring-2 ring-ink ring-offset-2 ring-offset-paper" : undefined}>
                    <BoothTile item={it} categories={data.categories} qty={n} hint={it.options.length > 0 ? "เลือกตัวเลือกได้" : undefined} maxed={it.trackStock && n >= it.stock} onAdd={() => add(it.id)} />
                  </li>
                );
              })}
            </ul>
          )}
          <div aria-hidden="true" className="no-print sticky bottom-0 -mx-6 mt-auto hidden gap-5 border-t border-line bg-paper px-6 py-3 text-[0.8125rem] text-ink-faint xl:flex">
            {([["/", "ค้นหา"], ["↵", "เพิ่มเมนูที่เลือก"], ["F1", "รับเงินสด"], ["F2", "พร้อมเพย์"], ["F3", "แบ่งจ่าย"], ["Esc", "ล้างค้นหา"]] as const).map(([k, t]) => (
              <span key={k} className="flex items-center gap-1.5 whitespace-nowrap"><kbd className="rounded-md bg-paper-deep px-1.5 py-0.5 text-xs font-semibold text-ink-soft">{k}</kbd>{t}</span>
            ))}
          </div>
        </section>

        {/* tablet / desktop: the cart sits beside the menu */}
        <aside className="no-print sticky top-0 hidden h-dvh p-3 lg:flex" aria-label="ตะกร้า"><div className="surface flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">{cartBody}</div></aside>
      </div>

      {/* phone: a bar above the bottom nav, opens the cart */}
      {count > 0 && (
      <div className="no-print fixed inset-x-0 bottom-[var(--nav-h)] z-30 flex gap-2.5 bg-paper px-4 py-2.5 lg:hidden short:bottom-0 short:left-16">
        <button className="relative grid h-16 w-16 shrink-0 place-items-center rounded-[18px] bg-slip shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)]" onClick={() => setPhoneCart(true)} aria-label={`ดูตะกร้า ${count} ชิ้น`}>
          <IconBag width={26} height={26} aria-hidden="true" />
          <span key={count} className="num pop absolute -right-1.5 -top-1.5 min-w-[1.625rem] whitespace-nowrap rounded-full bg-brand px-1.5 text-center text-sm font-bold leading-[1.625rem] text-onbrand" aria-hidden="true">{count}</span>
        </button>
        <button className="flex min-h-16 min-w-0 flex-1 items-center justify-between gap-3 rounded-[18px] bg-brand px-5 text-lg font-bold leading-[1.4] text-onbrand transition-[transform] duration-100 active:scale-[.98] motion-reduce:transition-none" onClick={() => (shortages.length > 0 ? setPhoneCart(true) : openPay("CASH"))}>
          <span className="whitespace-nowrap">{shortages.length > 0 ? "ของไม่พอ ดูตะกร้า" : "เก็บเงิน"}</span>
          <span key={totals.total} className="num rise whitespace-nowrap text-2xl leading-[1.1]">฿{baht(totals.total)}</span>
        </button>
      </div>
      )}
      <Sheet side open={phoneCart} onClose={() => setPhoneCart(false)} title="ตะกร้า">
        <div className="-mx-4 -my-4 flex min-h-[50vh] flex-col">{cartBody}</div>
      </Sheet>

      {paying !== null && snap && (
        <PaySheet
          key={paying}
          initialMode={payMode}
          boothId={data.booth.id}
          deviceNo={offline.deviceNo}
          setDeviceNo={offline.setDeviceNo}
          takenDeviceNos={staffDeviceNo === null ? takenDeviceNos : []}
          lines={snap.lines}
          bill={snap.bill}
          subtotal={snap.subtotal}
          issues={snapIssues}
          shop={shop}
          onClose={() => setPaying(null)}
          onSold={async (r) => { setCart({}); setCleared(null); setPaying(null); setDone({ ...r, bill: snap.bill }); await refresh(); }}
          onFail={async () => { await refresh(); }}
          saveOffline={offline.enqueue}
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
              <li key={b.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-3">
                {/* number and amount share the first line and never wrap; the item list gets the full width under them */}
                <div className="flex min-w-0 items-baseline justify-between gap-3">
                  <span className="num display shrink-0 whitespace-nowrap text-2xl">{b.label}</span>
                  <span className="num display shrink-0 whitespace-nowrap">฿{baht(b.total)}</span>
                </div>
                <button className="btn btn-danger btn-sm row-span-2" onClick={() => setVoiding({ id: b.id, label: b.label, total: b.total })}>ยกเลิก</button>
                <div className="min-w-0">
                  <span title={b.summary} className="line-clamp-2 break-words text-sm leading-[1.5]">{b.summary}</span>
                  <span className="num mt-0.5 flex items-center gap-2 whitespace-nowrap text-[0.8125rem] leading-[1.5] text-ink-faint">{clock(b.paidAt)}{b.method && <span className={`inline-flex min-h-6 items-center rounded-lg px-2 text-xs font-semibold leading-[1.4] ${b.method === "CASH" ? "bg-mustard-wash text-mustard" : b.method === "PROMPTPAY" ? "bg-info-wash text-info" : "bg-paper-deep text-ink-soft"}`}>{METHOD_LABEL[b.method]}</span>}</span>
                </div>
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

function CartBody({ lines, totals, shop, nextQueue, count, onQty, onClear, onPay, undo, recent, shortages }: {
  lines: { key: string; item: { id: string; name: string; trackStock: boolean; stock: number }; label: string; unit: number; qty: number }[];
  totals: { subtotal: number; discount: number; serviceAmount: number; total: number };
  shop: ShopPay; nextQueue: string; count: number; onQty: (key: string, n: number) => void; onClear: () => void; onPay: (m: "CASH" | "PROMPTPAY" | "SPLIT") => void; undo?: () => void;
  shortages: { key: string; name: string; left: number }[];
  recent: { id: string; label: string; total: number; paidAt: string | Date; method?: string | null }[];
}) {
  const pct = (bp: number) => `${bp / 100}`;
  return (
    <>
      <div className="flex items-center justify-between gap-2 px-5 pb-3 pt-5">
        <h2 className="text-lg font-semibold leading-[1.4]">{count > 0 ? <>ตะกร้า · <span className="num">{count}</span> ชิ้น</> : "ตะกร้า"}</h2>
        <div className="flex items-center gap-2">
          <span className="num whitespace-nowrap rounded-lg bg-brand-wash px-2.5 py-0.5 text-sm font-semibold text-accent-deep" aria-label={`คิวถัดไป ${nextQueue}`}>คิว {nextQueue}</span>
          {count > 0 && <button className="min-h-11 whitespace-nowrap px-1 text-sm text-ink-soft underline underline-offset-2" onClick={onClear}>ล้างตะกร้า</button>}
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
          <li key={key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-3">
            <span className="min-w-0">
              <span className="block break-words font-medium leading-[1.5] [overflow-wrap:anywhere]">{item.name}</span>
              {label && <span className="block break-words text-sm leading-[1.5] text-ink-soft [overflow-wrap:anywhere]">{label}</span>}
              <span className="num block whitespace-nowrap text-[0.8125rem] leading-[1.6] text-ink-soft">฿{baht(unit)} × {qty} = ฿{baht(unit * qty)}</span>
              {shortages.some((x) => x.key === key) && <span role="alert" className="block text-sm font-semibold leading-[1.5] text-chili">{(shortages.find((x) => x.key === key)?.left ?? 0) > 0 ? `เหลือ ${shortages.find((x) => x.key === key)?.left} ชิ้น ลดจำนวนก่อนเก็บเงิน` : "หมดแล้ว เอาออกจากตะกร้าก่อนเก็บเงิน"}</span>}
            </span>
            <Stepper value={qty} onChange={(n) => onQty(key, n)} max={item.trackStock ? item.stock : 99} label={label ? `${item.name} ${label}` : item.name} />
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
        <div className="grid grid-cols-2 gap-2.5">
          <button className="btn btn-brand btn-lg !px-2 whitespace-nowrap" onClick={() => onPay("CASH")} disabled={count === 0 || shortages.length > 0}>รับเงินสด<kbd aria-hidden="true" className="ml-2 hidden rounded-md bg-black/15 px-1.5 text-xs font-semibold lg:inline">F1</kbd></button>
          <button className="btn btn-brand btn-lg !px-2 whitespace-nowrap" onClick={() => onPay("PROMPTPAY")} disabled={count === 0 || shortages.length > 0}>รับโอน<kbd aria-hidden="true" className="ml-2 hidden rounded-md bg-black/15 px-1.5 text-xs font-semibold lg:inline">F2</kbd></button>
        </div>
        <button className="mx-auto mt-1 flex min-h-11 items-center whitespace-nowrap px-2 text-base font-semibold text-accent-deep underline underline-offset-2 disabled:opacity-50" onClick={() => onPay("SPLIT")} disabled={count === 0 || shortages.length > 0}>แบ่งจ่าย / หารบิล<kbd aria-hidden="true" className="ml-2 hidden rounded-md bg-paper-deep px-1.5 text-xs font-semibold text-ink-faint no-underline lg:inline">F3</kbd></button>
        <p className="mt-1 text-center text-sm text-ink-faint">ไม่มีส่งครัว ตัดแล้วขึ้นได้เลย</p>
      </div>
      {recent.length > 0 && (
        <div className="hidden border-t border-line px-5 pb-3 pt-3 xl:block">
          <h3 className="mb-1 text-[0.8125rem] font-semibold text-ink-soft">บิลล่าสุด</h3>
          <table className="num w-full border-collapse text-sm leading-[1.5]">
            <tbody>
              {recent.slice(0, 4).map((b) => (
                <tr key={b.id} className="border-t border-line first:border-t-0">
                  <td className="whitespace-nowrap py-1.5 font-semibold">{b.label}</td>
                  <td className="py-1.5">{b.method && <span className={`inline-flex rounded-md px-2 text-xs font-semibold leading-[1.6] ${b.method === "CASH" ? "bg-mustard-wash text-mustard" : b.method === "PROMPTPAY" ? "bg-info-wash text-info" : "bg-paper-deep text-ink-soft"}`}>{METHOD_LABEL[b.method as keyof typeof METHOD_LABEL] ?? b.method}</span>}</td>
                  <td className="whitespace-nowrap py-1.5 text-right font-semibold">฿{baht(b.total)}</td>
                  <td className="whitespace-nowrap py-1.5 text-right text-ink-faint">{clock(b.paidAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** Full screen after a sale: the queue number is what staff call out, so it is the biggest thing on screen. */
function DoneScreen({ done, onNext }: { done: Done; onNext: () => void }) {
  const [at] = useState(() => clock(new Date()));
  const shown = baht(done.total).length + 1; // "฿125,450" counts 8: up to 8 the big size, longer steps down, never wraps
  const cashPaid = done.paid.filter((p) => p.method === "CASH").reduce((n, p) => n + p.amount, 0);
  const received = cashPaid + done.change;
  const q = done.queueLabel.length;
  return (
    <div className="no-print fixed inset-0 z-50 grid overflow-y-auto bg-paper p-5 sm:place-items-center" role="dialog" aria-modal="true" aria-label={`รับเงินแล้ว คิว ${done.queueLabel}`}>
      <div className="mx-auto w-full max-w-md py-4 sm:min-h-0 lg:max-w-[65rem] lg:overflow-hidden lg:rounded-[28px] lg:bg-slip lg:py-0 lg:shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)] lg:grid lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex min-h-full min-w-0 flex-col justify-center sm:min-h-0 lg:p-10">
        <div className="flex items-center gap-3">
          <span className="check-pop grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-wash text-brand"><IconCheck width={24} height={24} aria-hidden="true" /></span>
          <h1 className="min-w-0 text-[1.375rem] font-bold leading-[1.45]">รับเงินแล้ว{done.offline ? " · เก็บไว้ในเครื่อง" : ""}</h1>
          <span className="num ml-auto whitespace-nowrap text-sm text-ink-faint">{at}</span>
        </div>
        <div className="float-in flex flex-col items-start gap-3 pb-5 pt-6" style={{ "--i": 1 } as React.CSSProperties}>
          <span className="text-sm leading-normal text-ink-soft">ยอดบิล</span>
          <span className={`num font-bold leading-none tracking-[-0.02em] whitespace-nowrap ${shown <= 8 ? "text-[3.5rem] sm:text-[5.5rem]" : shown <= 10 ? "text-[2.75rem] sm:text-[4.5rem]" : "text-4xl sm:text-6xl"}`}>฿{baht(done.total)}</span>
          <ul className="flex flex-wrap gap-2" aria-label="จ่ายด้วย">
            {done.paid.map((p) => (
              <li key={p.method} className={`num inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-base font-bold leading-[1.4] ${p.method === "CASH" ? "bg-mustard-wash text-mustard" : "bg-info-wash text-info"}`}>
                {p.method === "CASH" ? "เงินสด" : "โอน"}{done.paid.length > 1 && <> ฿{baht(p.amount)}</>}
              </li>
            ))}
          </ul>
        </div>
        {cashPaid > 0 && (
          <div style={{ "--i": 2 } as React.CSSProperties} className="float-in flex items-center justify-between gap-3 rounded-[18px] bg-paper-deep px-[18px] py-4">
            <div className="flex min-w-0 flex-col text-sm leading-normal text-ink-soft"><span className="num whitespace-nowrap">รับมา ฿{baht(received)}</span><b className="text-[1.0625rem] font-semibold text-ink">เงินทอน</b></div>
            <span className="num whitespace-nowrap text-[2.5rem] font-bold leading-none">฿{baht(done.change)}</span>
          </div>
        )}
        <div style={{ "--i": 3 } as React.CSSProperties} className="float-in mt-3 flex items-center gap-3.5 rounded-2xl px-4 py-3 shadow-[inset_0_0_0_1.5px_var(--color-edge)]">
          <span className="whitespace-nowrap text-sm text-ink-soft">{done.offline ? "คิว (ออฟไลน์)" : "คิว"}</span>
          {/* one line however long the number gets: the size steps down with its length instead of wrapping */}
          <span className={`num min-w-0 whitespace-nowrap font-bold leading-[1.1] ${q <= 5 ? "text-[1.875rem]" : "text-2xl"}`}>{done.queueLabel}</span>
          <span className="ml-auto whitespace-nowrap text-sm text-ink-soft max-[360px]:hidden">เรียกตามเลขนี้</span>
        </div>
        {done.offline && <p className="mt-3 rounded-xl bg-mustard-wash px-4 py-2.5 text-sm font-medium leading-normal">ออฟไลน์อยู่ — บิลนี้รออยู่ในเครื่อง ส่งของให้ลูกค้าได้เลย เรียกลูกค้าด้วยเลขนี้ตลอด ไม่ต้องแปลงเป็นเลขอื่นเมื่อสัญญาณกลับมา</p>}
        <div className="mt-6 flex gap-3">
          {!done.offline && <a className="btn btn-lg flex-1" href={`/receipt/${done.orderId}?print=1`} target="_blank" rel="noopener"><IconPrint width={20} height={20} aria-hidden="true" /> ใบเสร็จ<kbd aria-hidden="true" className="ml-2 hidden rounded-md bg-paper-deep px-1.5 text-xs font-semibold text-ink-soft lg:inline">P</kbd></a>}
          <button className="btn btn-brand btn-lg flex-[1.4]" onClick={onNext} autoFocus>ขายต่อ<kbd aria-hidden="true" className="ml-2 hidden rounded-md bg-black/15 px-1.5 text-xs font-semibold lg:inline">↵</kbd></button>
        </div>
      </div>
      {done.bill && done.bill.length > 0 && (
        <aside className="float-in hidden min-w-0 flex-col border-l border-line p-8 lg:flex" style={{ "--i": 2 } as React.CSSProperties} aria-label="รายการในบิล">
          <h2 className="text-lg font-semibold leading-[1.4]">รายการในบิล</h2>
          <ul className="mt-2 divide-y divide-line">
            {done.bill.map((b) => (
              <li key={b.key} className="flex items-baseline justify-between gap-3 py-2.5">
                <span className="min-w-0 break-words leading-[1.5] [overflow-wrap:anywhere]">{b.name}<span className="num block text-[0.8125rem] text-ink-soft">{b.qty} ชิ้น</span></span>
                <span className="num shrink-0 whitespace-nowrap font-bold">฿{baht(b.sum)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-auto flex items-baseline justify-between border-t border-line pt-4"><span className="text-lg font-semibold">รวม</span><span className="num text-2xl font-bold">฿{baht(done.total)}</span></div>
        </aside>
      )}
      </div>
    </div>
  );
}

function PaySheet({ initialMode, issues, boothId, deviceNo, setDeviceNo, takenDeviceNos, lines, bill, subtotal, shop, onClose, onSold, onFail, saveOffline }: {
  deviceNo: number | null; setDeviceNo: (n: number) => void; takenDeviceNos: number[];
  saveOffline: (sale: Omit<OfflineSale, "ticket" | "state" | "boothId">, device: number, day: string) => string | null;
  initialMode: "CASH" | "PROMPTPAY" | "SPLIT"; issues: string[]; boothId: string; lines: { menuItemId: string; qty: number; picks: Pick[]; unit: number }[]; subtotal: number; shop: ShopPay;
  bill: { key: string; name: string; qty: number; sum: number }[];
  onClose: () => void; onSold: (r: Done) => Promise<void>; onFail: () => Promise<void>;
}) {
  const online = useOnline();
  const [method, setMethod] = useState<Method>(initialMode === "PROMPTPAY" ? "PROMPTPAY" : "CASH");
  const [receivedText, setReceivedText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [discountText, setDiscountText] = useState("");
  const [discountOpen, setDiscountOpen] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);
  const [split, setSplit] = useState(initialMode === "SPLIT"); // paying with more than one method / in several goes
  const [parts, setParts] = useState<SplitPart[]>([]);
  // The on-screen keypad types into whichever of the two amount fields was touched last (received by default).
  const [focused, setFocused] = useState<"received" | "discount">("received");
  const target = discountOpen ? focused : "received";
  const activeRing = (f: "received" | "discount") => (discountOpen && target === f ? " !border-brand ring-2 ring-brand/40" : "");
  // typing digits works at once: the "received" field is focused when the sheet opens (the on-screen keypad stays; no system keyboard because the field is inputMode=none)
  useEffect(() => { if (!split && method === "CASH") document.getElementById("received")?.focus({ preventScroll: true }); }, [split, method]);
  // One id per opening of this sheet: if the response is lost and the button is pressed again, the server returns the same sale.
  const [submissionId] = useState(() => crypto.randomUUID());

  const typedDiscount = parseBaht(discountText || "0") ?? 0;
  const discount = Math.min(typedDiscount, subtotal);
  const t = useMemo(
    () => calcTotals({ lines: [{ price: subtotal, qty: 1 }], discount, serviceBp: shop.serviceBp }),
    [subtotal, discount, shop],
  );
  const received = receivedText === "" ? null : parseBaht(receivedText);
  const tooMuch = (split ? parts.some((p) => p.method === "CASH" && (p.received ?? 0) > MAX_CASH_RECEIVED) : method === "CASH" && (received ?? 0) > MAX_CASH_RECEIVED);
  const [maybeSent, setMaybeSent] = useState(false); // an answer never arrived: the sale may exist, so only a retry with the same id is safe
  const blocked = !pending && !maybeSent && issues.length > 0; // while our own sale is being saved (or may have been) stock/price moves are our own doing
  const badReceived = !split && method === "CASH" && receivedText !== "" && parseBaht(receivedText) === null;
  const short = blocked || badReceived || tooMuch || (split ? parts.length === 0 || remainingOf(t.total, parts) !== 0 : method === "CASH" && (received === null ? t.total : received) < t.total);
  const change = method === "CASH" && received !== null ? received - t.total : 0;
  const payload = method === "PROMPTPAY" && shop.promptPayId ? promptPayPayload(shop.promptPayId, t.total) : null;

  function confirm() {
    setError(null);
    start(async () => {
      const pay = split
        ? { payments: parts.map((p) => ({ method: p.method, amount: p.amount, ...(p.method === "CASH" ? { received: p.received } : {}) })) }
        : { method, ...(method === "CASH" ? { received: received ?? t.total } : {}) };
      const send = { boothId, submissionId, lines, ...pay, ...(discount > 0 ? { discount } : {}) };
      // for the done screen: each method once, with what it covered (a split bill may use the same method twice)
      const paidOf: Done["paid"] = [];
      for (const p of split ? parts : [{ method, amount: t.total }]) {
        const m = p.method === "CASH" ? "CASH" : "PROMPTPAY";
        const hit = paidOf.find((x) => x.method === m);
        if (hit) hit.amount += p.amount; else paidOf.push({ method: m, amount: p.amount });
      }
      let r;
      if (typeof navigator !== "undefined" && !navigator.onLine) r = null;
      else {
        try { r = await withTimeout(boothSaleAction(send), 8000); } catch { r = null; } // no answer: treat as offline, the same id makes a retry safe
      }
      if (r === null) {
        setMaybeSent(true);
        // Offline: keep the sale on this device. Goods are handed over now; the real queue number comes when it is sent.
        const cashChange = !split && method === "CASH" ? Math.max(0, (received ?? t.total) - t.total) : split ? parts.reduce((s, p) => s + (p.method === "CASH" ? Math.max(0, (p.received ?? p.amount) - p.amount) : 0), 0) : 0;
        const day = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
        if (deviceNo === null) { setError("เลือกเลขเครื่องก่อน (ใช้นำหน้าเลขคิวตอนออฟไลน์)"); return; }
        const ticket = saveOffline({
          submissionId, at: Date.now(), lines, total: t.total, change: cashChange,
          ...(discount > 0 ? { discount } : {}),
          ...("payments" in pay ? { payments: pay.payments } : { method: pay.method, ...(pay.method === "CASH" ? { received: pay.received } : {}) }),
        }, deviceNo, day);
        if (ticket === null) { setError("เครื่องนี้เก็บบิลไม่ได้ (พื้นที่เต็มหรือโหมดส่วนตัว) อย่าส่งของ รอสัญญาณกลับมาก่อน"); return; }
        await onSold({ orderId: "", queueLabel: ticket, total: t.total, change: cashChange, paid: paidOf, offline: true });
        return;
      }
      if (!r.ok) { setError(r.error); await onFail(); return; }
      await onSold({ orderId: r.orderId, queueLabel: r.queueLabel, total: r.total, change: r.change, paid: paidOf });
    });
  }

  const lineCount = bill.reduce((n, b) => n + b.qty, 0);
  const notes: { label: string; sub: string; bg: string; add: () => void }[] = [
    { label: "พอดี", sub: "ไม่ต้องทอน", bg: NOTE_BG.exact, add: () => setReceivedText(String(t.total / 100)) },
    ...NOTES.map((n) => ({ label: String(n.v / 100), sub: "แบงก์", bg: n.bg, add: () => setReceivedText(String(((received ?? 0) + n.v) / 100)) })),
  ];
  return (
    <Sheet open page onClose={() => !pending && onClose()} title="เก็บเงิน · บูธ">
      <div className="mx-auto grid max-w-[56rem] gap-4 lg:grid-cols-[minmax(18.75rem,25rem)_minmax(0,28.75rem)] lg:items-start lg:justify-center lg:gap-5">
        {/* the bill: collapsed under the pay card on a phone, always open beside it on a wide screen */}
        <section aria-label="รายการในบิล" className="card min-w-0 px-4 pb-3 pt-1 max-lg:order-2 lg:order-1">
          <button type="button" className="flex min-h-12 w-full items-center justify-between text-left font-semibold lg:pointer-events-none" aria-expanded={recapOpen} onClick={() => setRecapOpen((o) => !o)}>
            <span>รายการในบิล <span className="num font-medium text-ink-faint">{lineCount} รายการ</span></span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`text-ink-faint transition-transform lg:hidden ${recapOpen ? "rotate-180" : ""}`}><path d="m6 9 6 6 6-6" /></svg>
          </button>
          <div className={recapOpen ? "" : "max-lg:hidden"}>
            <ul className="divide-y divide-line">
              {bill.map((b) => (
                <li key={b.key} className="flex items-baseline gap-3 py-2.5 text-sm">
                  <span className="num w-7 shrink-0 text-ink-faint">{b.qty}×</span>
                  <span className="min-w-0 flex-1 break-words leading-[1.5]">{b.name}</span>
                  <span className="num shrink-0">฿{baht(b.sum)}</span>
                </li>
              ))}
            </ul>
            <dl className="num mt-2 space-y-1 border-t border-line pt-2 text-sm text-ink-soft">
              <div className="flex justify-between"><dt>รวมรายการ</dt><dd>฿{baht(subtotal)}</dd></div>
              {t.discount > 0 && <div className="flex justify-between"><dt>ส่วนลด</dt><dd>−฿{baht(t.discount)}</dd></div>}
              {t.serviceAmount > 0 && <div className="flex justify-between"><dt>ค่าบริการ {shop.serviceBp / 100}%</dt><dd>฿{baht(t.serviceAmount)}</dd></div>}
            </dl>
            <button type="button" className="btn btn-sm btn-quiet mt-1 !px-1 !text-accent-deep" aria-expanded={discountOpen} onClick={() => { setDiscountOpen((o) => !o); setFocused(discountOpen ? "received" : "discount"); }}>
              {discountOpen ? "ซ่อนส่วนลด" : t.discount > 0 ? "แก้ส่วนลด" : "ใส่ส่วนลด"}
            </button>
            {typedDiscount > subtotal && <p role="alert" className="mt-1 text-sm font-semibold text-chili-deep">ส่วนลดเกินยอดรายการ ระบบหักให้สูงสุด ฿{baht(subtotal)}</p>}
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
            <b className="num block whitespace-nowrap text-[2.75rem] font-bold leading-[1.15]">฿{baht(t.total)}</b>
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
                  <button key={n.label} type="button" className={`num flex min-h-[3.5rem] flex-col items-center justify-center whitespace-nowrap rounded-2xl bg-slip text-base font-bold leading-[1.2] shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)] transition-[transform] duration-100 active:scale-[.97] motion-reduce:transition-none ${n.label === "พอดี" ? "text-brand" : ""}`} onClick={n.add} aria-label={n.label === "พอดี" ? "รับพอดี" : `เพิ่ม ${n.label} บาท`}>
                    {n.label === "พอดี" ? n.label : `฿${n.label}`}<small className="text-xs font-medium text-ink-faint">{n.sub}</small>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-paper px-3.5 py-1.5">
                <label htmlFor="received" className="text-sm text-ink-soft">รับมา</label>
                <input id="received" className={`field num !min-h-14 !flex-1 !border-0 !bg-transparent text-right text-[1.75rem] font-bold placeholder:text-base placeholder:font-normal placeholder:text-ink-faint${activeRing("received")}`} inputMode="none" onFocus={() => setFocused("received")} placeholder="ไม่กรอก = รับพอดี" value={receivedText} onChange={(e) => setReceivedText(e.target.value)} aria-invalid={receivedText !== "" && received === null} />
                <button type="button" className="min-h-11 px-1.5 text-[0.8125rem] font-semibold text-accent-deep" onClick={() => setReceivedText("")}>ล้าง</button>
              </div>
              <div className="[&_button]:!min-h-11 [&_button]:!rounded-xl [&_button]:!border-0 [&_button]:!bg-paper [&_.grid]:!gap-2 [&_.grid]:!mt-0"><Keypad value={target === "discount" ? discountText : receivedText} onChange={target === "discount" ? setDiscountText : setReceivedText} allowDot={target === "discount"} /></div>
              <div aria-live="polite" className={`rounded-[18px] px-[18px] py-3.5 ${change > 0 ? "bg-mustard-wash" : "bg-paper"}`}>
                <div className="flex items-center justify-between gap-3">
                  <span className={`text-[1.0625rem] font-semibold ${change > 0 ? "text-mustard" : "text-ink-soft"}`}>{change >= 0 ? "เงินทอน" : "ยังขาดอีก"}</span>
                  <b key={received === null ? "x" : change} className={`num rise whitespace-nowrap text-[2.5rem] font-bold leading-none ${received !== null && change < 0 ? "text-chili" : change > 0 ? "text-mustard" : ""}`}>฿{baht(received === null ? 0 : Math.abs(change))}</b>
                </div>
                {received !== null && change > 0 && <ChangeBreakdown change={change} />}
              </div>
            </>
          )}

          {!split && method === "PROMPTPAY" && (
            <div className="py-1.5 text-center">
              {!online && <p role="alert" className="mb-2 rounded-xl bg-mustard-wash px-3 py-2 text-sm font-semibold">ออฟไลน์: QR ยังใช้ได้ แต่เช็คยอดเงินเข้าในแอปธนาคารไม่ได้ ให้ลูกค้าโชว์สลิปโอนสำเร็จก่อนส่งของ หรือรับเงินสดแทน</p>}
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

          {badReceived && <p role="alert" className="text-center text-sm font-semibold text-chili-deep">จำนวนเงินที่รับไม่ใช่ตัวเลข ล้างแล้วพิมพ์ใหม่ (ตรวจว่าแป้นพิมพ์ไม่ใช่ภาษาไทย)</p>}
          {blocked && (
            <div role="alert" className="rounded-xl bg-chili-wash px-3 py-2.5 text-sm font-semibold text-chili-deep">
              มีการเปลี่ยนแปลงระหว่างเก็บเงิน: {issues.join(" · ")} — ปิดแล้วเปิดใหม่ให้ยอดตรงกับข้อมูลล่าสุด
              <button type="button" className="btn btn-sm mt-2 block w-full" disabled={pending} onClick={onClose}>กลับไปแก้ตะกร้า</button>
            </div>
          )}
          {error && <p role="alert" className="font-bold text-chili-deep">{error}</p>}
          {tooMuch && <p role="alert" className="text-center text-sm font-semibold text-chili-deep">เงินที่รับมากเกินไป (สูงสุด ฿{baht(MAX_CASH_RECEIVED)}) ตรวจจำนวนเงินอีกครั้ง</p>}
          {deviceNo === null && (
            <div role="group" aria-label="เลขเครื่อง" className="rounded-xl bg-mustard-wash p-3 text-center">
              <p className="text-sm font-semibold">เครื่องนี้คือเครื่องที่เท่าไหร่? <span className="font-normal text-ink-soft">(เลือกครั้งเดียว ใช้นำหน้าเลขคิวตอนเน็ตหลุด แต่ละเครื่องในบูธต้องใช้เลขไม่ซ้ำกัน)</span></p>
              <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                {DEVICE_NUMBERS.map((n) => <button key={n} type="button" disabled={takenDeviceNos.includes(n)} title={takenDeviceNos.includes(n) ? "เป็นเลขของพนักงานแล้ว" : undefined} className="btn h-11 w-11 !p-0 num" onClick={() => setDeviceNo(n)}>{n}</button>)}
              </div>
            </div>
          )}
          <button className="btn btn-brand btn-lg w-full" onClick={confirm} disabled={pending || short}>
            {pending ? "กำลังบันทึก…" : !split && method === "PROMPTPAY" ? "ได้รับเงินแล้ว" : `ยืนยันรับเงิน ฿${baht(t.total)}`}
          </button>
        </section>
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
