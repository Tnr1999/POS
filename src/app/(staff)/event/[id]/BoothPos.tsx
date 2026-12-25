"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useNow } from "@/lib/useNow";
import { QrSvg } from "@/components/QrSvg";
import { useSearchParams } from "next/navigation";
import { Sheet } from "@/components/Sheet";
import { Stepper } from "@/components/Stepper";
import { OnlineBanner, useOnline } from "@/components/OnlineBanner";
import { CategoryTiles } from "@/components/pos/MenuCard";
import { BoothTile } from "@/components/pos/BoothTile";
import { BoothTint } from "@/components/BoothTint";
import { IconBag, IconCheck, IconSearch } from "@/components/icons";
import { baht, parseBaht } from "@/lib/money";
import { resolvePicks, type OptionGroup, type Pick } from "@/lib/options";
import { promptPayPayload } from "@/lib/promptpay";
import { isLow } from "@/lib/stock";
import { clock } from "@/lib/time";
import { calcTotals } from "@/lib/totals";
import { useLive } from "@/lib/useLive";
import { MAX_CASH_RECEIVED } from "@/lib/cashLimit";
import { DEVICE_NUMBERS, pendingQty, withTimeout, type OfflineSale } from "@/lib/boothOffline";
import { useToast } from "@/components/Toast";
import { useOfflineSales } from "./useOfflineSales";
import { OfflineBar } from "./OfflineBar";
import { SlipPendingBar } from "@/components/SlipPendingBar";
import { BoothBills } from "./BoothBills";
import { boothStyle } from "@/lib/boothColor";
import { rememberBooth } from "@/lib/lastBooth";
import type { BoothData } from "@/server/booth";
import type { ShopPay } from "../../shop/CheckoutSheet";
import { BoothSlip } from "./BoothSlip";
import { PrintBill } from "./PrintBill";
import { PayIconCash, PayIconClose, PayIconDown, PayIconPencil, PayIconPlus, PayIconSplit, PayKeys, PayNotes, SplitParts, addSplitPart, keep, typeKey } from "./BoothPay";
import { IconQr } from "@/components/icons";
import { remainingOf, type SplitPart } from "@/components/pos/SplitPay";
import { logoutAction } from "@/app/login/actions";
import { lineKey, withoutBill } from "@/lib/cartBill";
import { shopDayOf } from "@/lib/shopDay";
import { claimOnce, forgetBooked, idFor, orphan, type Orphan } from "@/lib/pendingBill";
import { boothSaleAction, boothSaleStatusAction, voidBoothAction } from "../actions";

type Initial = BoothData & { v: string };
type Method = "CASH" | "PROMPTPAY";
const METHOD_LABEL = { CASH: "เงินสด", PROMPTPAY: "โอน", CARD: "บัตร", SPLIT: "แบ่งจ่าย" } as const; // CARD: bills paid before card was removed
/** A cart line is an item plus the options picked for it; the same item with other options is another line. */
type Cart = Record<string, { itemId: string; picks: Pick[]; qty: number }>;
const DAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** "วันพุธที่ 16 ธ.ค. 21:25" in the shop's own time (UTC+7), whatever the device's zone is set to. */
function shopClock(ms: number) {
  const d = new Date(ms + 7 * 3600_000);
  const hm = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  return `วัน${DAYS[d.getUTCDay()]}ที่ ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${hm}`;
}
type Done = { orderId: string; /** the id the phone made for this sale: finds an offline sale on the server once it has synced */ submissionId?: string; queueLabel: string; total: number; change: number; /** how it was paid: one entry per method, so the done screen can say cash or transfer */ paid: { method: "CASH" | "PROMPTPAY"; amount: number }[]; /** saved on this device only, not sent yet */ offline?: boolean; /** something the cashier must read on this screen (a toast would sit behind it) */ note?: string; /** the frozen bill, for the wide done screen */ bill?: { key: string; name: string; qty: number; sum: number }[] };

/** A slim answer ("menuSame") leaves the menu out and sends only each item's stock: put the held menu back and apply the new stock. */
function mergeBooth(prev: Initial, next: Initial): Initial {
  const slim = next as Initial & { menuSame?: boolean; stock?: Record<string, number> };
  if (!slim.menuSame || !slim.stock) return next;
  const stock = slim.stock;
  return { ...next, categories: prev.categories, items: prev.items.map((i) => ({ ...i, stock: stock[i.id] ?? i.stock })) };
}

/** Bills this tab learned were booked, whichever page instance asked: a page opened later must not collect them again. */
const knownBooked = new Set<string>();
/** Bills the cashier threw away: a page that was left and is still waiting must not keep them on the device or say anything about them. */
const thrownAway = new Set<string>();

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
  // A sale whose answer never came back keeps its id until we know the result, even if the sheet is closed and opened again (otherwise the retry makes a second bill).
  const unsettled = useRef<{ fp: string; id: string; snap: NonNullable<typeof snap> } | null>(null);
  const [paying, setPaying] = useState<number | null>(null); // a counter: each open is a fresh sheet and a fresh submission id
  const [payMode, setPayMode] = useState<"CASH" | "PROMPTPAY" | "SPLIT">("CASH");
  // The bill is frozen when the pay sheet opens: later stock changes can't change the amount under the cashier's hands.
  const [snap, setSnap] = useState<{ lines: { menuItemId: string; qty: number; picks: Pick[]; unit: number }[]; bill: { key: string; name: string; qty: number; sum: number }[]; subtotal: number } | null>(null);
  const [phoneCart, setPhoneCart] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const [hi, setHi] = useState(-1); // highlighted search result (arrow keys); Enter adds it
  const params = useSearchParams();
  const [bills, setBills] = useState(() => params.get("bills") === "1"); // the "บิล" entry of the menu opens the list
  const wantBills = params.get("bills") === "1";
  const [seenWant, setSeenWant] = useState(wantBills);
  if (seenWant !== wantBills) { setSeenWant(wantBills); setBills(wantBills); } // pressing "บิล" while already on this page changes only the address
  const urlBills = (on: boolean) => { try { window.history.replaceState(null, "", on ? `/event/${initial.booth.id}?bills=1` : `/event/${initial.booth.id}`); } catch { /* ignore */ } }; // the address follows (menu highlight, reload) without loading a page
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const on = () => { setBills(true); urlBills(true); }; const off = () => { setBills(false); urlBills(false); }; window.addEventListener("pos-open-bills", on); window.addEventListener("pos-close-bills", off); return () => { window.removeEventListener("pos-open-bills", on); window.removeEventListener("pos-close-bills", off); }; }, []); // the menu's "บิล" opens the list here without loading a page (works with no signal)
  const closeBills = () => { setBills(false); urlBills(false); };
  const [done, setDone] = useState<Done | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null); // the booth name lives in the top menu bar on tablets
  useEffect(() => { const t = setTimeout(() => setSlot(document.getElementById("topnav-lead")), 0); return () => clearTimeout(t); }, []);
  const [cleared, setCleared] = useState<Cart | null>(null); // the cart just cleared, so one tap brings it back
  const [cartLoaded, setCartLoaded] = useState(false);
  // The cart survives going to another screen (summary, bills page, a reload): kept for this tab only, per booth.
  const cartKey = `pos-cart:${initial.booth.id}`;
  // A sale whose answer never came is remembered with the cart (so leaving the page and coming back asks the system first), and a bill whose cart was cleared
  // becomes an "orphan": the next customer's identical order must never reuse its id; we only find out whether it was booked and say so.
  const pendKey = `pos-unsettled:${initial.booth.id}`;
  const orphans = useRef<Orphan<NonNullable<typeof snap>>[]>([]);
  const paidOrphans = useRef<{ id: string; snap: NonNullable<typeof snap> }[]>([]); // earlier bills found booked while their cart sat cleared (so "undo" can take them out)
  const handled = useRef(new Set<string>()); // submission ids already taken out of the cart: never twice
  const toast = useToast();
  const payingRef = useRef<number | null>(null);
  // A page that was left keeps working until its last answer arrives; it must never write its old picture over the memory of the page that replaced it.
  const onScreen = useRef(false);
  useEffect(() => { onScreen.current = true; return () => { onScreen.current = false; }; }, []);
  const savePending = () => { if (!onScreen.current) return; try { if (unsettled.current || orphans.current.length) sessionStorage.setItem(pendKey, JSON.stringify({ cur: unsettled.current, orphans: orphans.current })); else sessionStorage.removeItem(pendKey); } catch { /* ignore */ } };
  // The page that sent a bill may already be gone when its answer comes: take the bill's lines out of the stored cart too, so a page opened later never shows them again.
  // This bill is booked (any route): remember that, and clean what this tab stored. The stored cart is touched ONLY when the stored pending sale is this very bill,
  // otherwise it belongs to the next customer. Call it BEFORE unsettled.current is cleared and saved.
  // inSystem: the server really has it. A sale only kept on this device (offline) is NOT known booked: tapping pay again later must still go through.
  const forgetStored = (id: string, lines: NonNullable<typeof snap>["lines"], inSystem = true) => {
    if (inSystem) knownBooked.add(id);
    try {
      const r = forgetBooked(sessionStorage.getItem(pendKey), sessionStorage.getItem(cartKey), id, lines,
        (c, l) => withoutBill(c as Cart, l as NonNullable<typeof snap>["lines"]), (c) => Object.values(c as Cart).some((x) => x.qty > 0));
      if (r.pend === null) sessionStorage.removeItem(pendKey); else if (r.pend !== undefined) sessionStorage.setItem(pendKey, r.pend);
      if (r.cart === null) sessionStorage.removeItem(cartKey); else if (r.cart !== undefined) sessionStorage.setItem(cartKey, r.cart);
    } catch { /* ignore */ }
  };
  const clearedBill = useRef<string | null>(null); // the id of the pending bill the cart held when it was cleared (what "put it back" gives back)
  // The notice waits while a pay sheet is open (it would sit under it, unseen) and shows once the sheet closes.
  const sayQueue = useRef<string[]>([]);
  const said = (r: { queueLabel?: string; total?: number }, tail: string) => {
    const msg = `บิลก่อนหน้าเข้าระบบแล้ว คิว ${r.queueLabel ?? ""} ฿${baht(r.total ?? 0)} ${tail}`;
    if (payingRef.current !== null) sayQueue.current.push(msg); else toast(msg, "ok", { label: "รับทราบ", run: () => {}, keep: true }); // stays until the cashier taps it
  };
  const settling = useRef(false);
  /** Asks the system about every bill whose answer never came: the one the cart still holds (when no pay sheet is open) and the ones whose cart was cleared. */
  async function settleAll() {
    if (settling.current) return;
    settling.current = true;
    try {
      const cur = unsettled.current;
      if (cur && payingRef.current === null) {
        try {
          const r = await boothSaleStatusAction(initial.booth.id, cur.id);
          if (r.ok && r.found && unsettled.current?.id === cur.id && payingRef.current === null && claimOnce(handled.current, cur.id)) {
            forgetStored(cur.id, cur.snap.lines);
            unsettled.current = null;
            setCart((c) => withoutBill(c, cur.snap.lines));
            said(r, "เอาออกจากตะกร้าให้แล้ว ไม่ต้องเก็บซ้ำ");
          }
        } catch { /* keep: ask again later */ }
      }
      for (const o of [...orphans.current]) {
        try {
          const r = await boothSaleStatusAction(initial.booth.id, o.id);
          if (!r.ok) continue;
          if (r.found) { knownBooked.add(o.id); orphans.current = orphans.current.filter((x) => x.id !== o.id); paidOrphans.current = [...paidOrphans.current, { id: o.id, snap: o.snap }]; said(r, "ไม่ต้องเก็บซ้ำ"); }
          else if (Date.now() - o.at > 300_000) orphans.current = orphans.current.filter((x) => x.id !== o.id); // never reached the system
        } catch { /* keep */ }
      }
    } finally { settling.current = false; savePending(); }
  }
  const settleOrphans = settleAll;
  // One decision point: whenever the cart becomes empty (cleared, or emptied line by line) the pending bill stops belonging to it, so the next customer's identical order can never be mistaken for it.
  useEffect(() => {
    if (!cartLoaded || Object.values(cart).some((l) => l.qty > 0) || paying !== null || !unsettled.current) return; // a line at quantity 0 counts as empty too
    const o = orphan(unsettled.current, orphans.current);
    orphans.current = o.orphans; unsettled.current = o.cur; savePending();
    void settleAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, cartLoaded, paying]);
  // "Put it back" after clearing: the cart is that old bill's again (it may already be booked: then it comes back without those lines).
  const undoClear = () => {
    const back = cleared;
    if (!back) return;
    const cid = clearedBill.current;
    const paid = cid ? paidOrphans.current.find((p) => p.id === cid) : undefined;
    if (paid) { setCart(withoutBill(back, paid.snap.lines)); toast("บิลนี้เข้าระบบไปแล้ว เอาออกจากตะกร้าให้"); }
    else {
      setCart(back);
      const o = cid ? orphans.current.find((x) => x.id === cid) : undefined;
      if (o && !unsettled.current) { orphans.current = orphans.current.filter((x) => x.id !== o.id); unsettled.current = { fp: o.fp, id: o.id, snap: o.snap }; savePending(); }
    }
    setCleared(null);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { payingRef.current = paying; if (paying === null && sayQueue.current.length) { const m = sayQueue.current; sayQueue.current = []; m.forEach((x) => toast(x, "ok", { label: "รับทราบ", run: () => {}, keep: true })); } }, [paying]);
  // Something is waiting for an answer: keep asking (a network blip the device never noticed must not leave the cashier guessing).
  useEffect(() => {
    const t = setInterval(() => { if (unsettled.current || orphans.current.length) void settleAll(); }, 5000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const on = () => { void settleOrphans(); }; window.addEventListener("online", on); return () => window.removeEventListener("online", on); }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      try { const raw = sessionStorage.getItem(cartKey); if (raw) setCart((c) => (Object.keys(c).length ? c : (JSON.parse(raw) as Cart))); } catch { /* ignore */ }
      try {
        const p = JSON.parse(sessionStorage.getItem(pendKey) ?? "null") as { cur: typeof unsettled.current; orphans: typeof orphans.current } | null;
        if (p) { if (!unsettled.current) unsettled.current = p.cur; orphans.current = p.orphans ?? []; }
      } catch { /* ignore */ }
      setCartLoaded(true);
      void settleOrphans();
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartKey]);
  useEffect(() => {
    if (!cartLoaded) return;
    try { if (Object.keys(cart).length) sessionStorage.setItem(cartKey, JSON.stringify(cart)); else sessionStorage.removeItem(cartKey); } catch { /* ignore */ }
  }, [cart, cartKey, cartLoaded]);
  useEffect(() => {
    if (Object.keys(cart).length === 0) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [cart]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (cartLoaded) savePending(); }, [paying, cart, cartLoaded]);
  const [choosing, setChoosing] = useState<string | null>(null); // item whose options are being picked

  const byId = useMemo(() => new Map(data.items.map((i) => [i.id, i])), [data.items]);
  const boothCatCounts = useMemo(() => { const m: Record<string, number> = {}; for (const i of data.items) if (i.categoryId) m[i.categoryId] = (m[i.categoryId] ?? 0) + 1; return m; }, [data.items]);
  // Quantities are NOT silently lowered when stock drops: a line that no longer fits stays as typed and is flagged, and paying is blocked until staff fix the cart.
  // A line whose options no longer fit the item is dropped.
  const left = new Map(data.items.map((i) => [i.id, i.trackStock ? Math.max(0, i.stock) : Infinity]));
  const shortages: { key: string; name: string; left: number }[] = [];
  const dropped: string[] = []; // lines taken out of the cart because the owner removed the option they used
  const lines = Object.entries(cart).flatMap(([key, l]) => {
    const item = byId.get(l.itemId);
    if (!item || l.qty <= 0) return [];
    let opt: { delta: number; label: string };
    try { opt = resolvePicks(item.options, l.picks); } catch { dropped.push(item.name); return []; }
    const avail = left.get(item.id) ?? 0;
    if (l.qty > avail) shortages.push({ key, name: item.name, left: Number.isFinite(avail) ? avail : 0 });
    left.set(item.id, avail - Math.min(l.qty, avail));
    return [{ key, item, picks: l.picks, label: opt.label, unit: Math.max(0, item.price + opt.delta), qty: l.qty }];
  });
  const openPay = (m: "CASH" | "PROMPTPAY" | "SPLIT" = "CASH") => {
    if (lines.length === 0 || shortages.length > 0) return;
    const fpNow = JSON.stringify(lines.map((l) => ({ menuItemId: l.item.id, qty: l.qty, picks: l.picks, unit: l.unit })));
    const un = unsettled.current;
    if (un && un.fp !== fpNow) { // an earlier bill never got an answer: it may be in the system already, so settle that one first
      setSnap(un.snap); setPayMode("CASH"); setPaying((n) => (n ?? 0) + 1);
      return;
    }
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
    ...snap.lines.flatMap((l, i) => {
      const it = byId.get(l.menuItemId);
      if (!it) return [`${(snap.bill[i]?.name ?? "รายการหนึ่ง").split(" · ")[0]} ไม่มีในเมนูแล้ว`];
      let now: number;
      try { now = Math.max(0, it.price + resolvePicks(it.options, l.picks).delta); } catch { return [`${it.name} ตัวเลือกเปลี่ยน`]; }
      return now !== l.unit ? [`${it.name} ราคาเปลี่ยนเป็น ฿${baht(now)}`] : [];
    }),
  ] : [];

  // Desktop keyboard: "/" search, F1 cash, F2 transfer, F3 split, P print bill on the done screen. Ignored while typing in a field or while a sheet is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      if (done) {
        if (e.code === "KeyP" && !e.repeat && !e.isComposing && !typing) { window.dispatchEvent(new Event("pos-print-bill")); e.preventDefault(); } // the print button on this screen listens
        return;
      }
      if (paying !== null || phoneCart || bills || choosing) return;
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

  /* eslint-disable react-hooks/immutability -- unsettled is a ref (not state); writes happen in event handlers */
  const cartBody = (
    <CartBody dropped={dropped} lines={lines} totals={totals} shop={shop} nextQueue={data.nextQueue} count={count} onQty={setQty} onClear={() => { clearedBill.current = unsettled.current?.id ?? null; paidOrphans.current = []; setCleared(cart); setCart({}); }} undo={cleared ? undoClear : undefined} onPay={(m) => { setPhoneCart(false); openPay(m); }} recent={data.recent} shortages={shortages} />
  );

  return (
    <>
      {offline.online && <OnlineBanner stale={stale} />}
      <SlipPendingBar side="EVENT" />
      <OfflineBar online={offline.online} syncing={offline.syncing} queue={offline.queue} synced={offline.synced} onRetry={offline.retry} deviceNo={offline.deviceNo} onDevice={offline.setDeviceNo} locked={staffDeviceNo !== null} taken={takenDeviceNos} onAck={offline.acknowledge} />
      <BoothTint prefix={data.booth.prefix} />
      {!bills && (<>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_min(21.25rem,40vw)] 2xl:grid-cols-[minmax(0,1fr)_clamp(340px,22vw,420px)]" style={boothStyle(data.booth.prefix)}>
        <section className="flex min-w-0 flex-col px-4 pb-[calc(var(--nav-h)+6rem)] pt-3 lg:min-h-[calc(100dvh-var(--topnav-h))] lg:px-6 lg:pb-0 short:pb-24 short:pt-2">
          <div className="mt-1 lg:flex lg:items-start lg:gap-3">
          {slot && createPortal(
            <Link href="/event?pick=1" className="inline-flex h-11 max-w-[22rem] items-center gap-2.5 rounded-xl bg-paper-deep px-4 text-[0.9375rem] font-bold" aria-label={`บูธ ${data.booth.name} เปลี่ยนบูธ`}>
              <i className="bg-booth h-2.5 w-2.5 shrink-0 rounded-full" aria-hidden="true" /><span className="truncate">{data.booth.name}</span><span aria-hidden="true" className="text-ink-soft">▾</span>
            </Link>, slot)}
          <header className="lg:max-w-[13rem] lg:shrink-0 xl:max-w-[24rem]">
            <div className="flex items-center gap-2">
              <h1 className="sr-only">{data.booth.name}</h1>
              <Link href="/event?pick=1" className="btn min-w-0 flex-1 topnav:!hidden !min-h-12 !justify-start !rounded-2xl !px-4 lg:max-w-[22.5rem] lg:!min-h-14 lg:!bg-paper-deep lg:!shadow-none" aria-label={`บูธ ${data.booth.name} เปลี่ยนบูธ`}><span className="flex min-w-0 items-center gap-2.5"><i className="bg-booth h-2.5 w-2.5 shrink-0 rounded-full" aria-hidden="true" /><span className="truncate font-semibold">{data.booth.name}</span><span aria-hidden="true">▾</span></span></Link>
              <p className="ml-auto shrink-0 text-right leading-tight lg:hidden"><span className="block text-xs text-ink-soft">{offline.online ? "คิวถัดไป" : "คิวถัดไป (เก่า)"}</span><span className="num display block text-2xl font-bold">{data.nextQueue}</span></p>
            </div>
            <div className="num mt-1.5 flex flex-wrap items-center gap-x-3 text-[0.8125rem] leading-5 text-ink-soft" suppressHydrationWarning>
              <span className="max-sm:hidden topnav:!hidden">{shopClock(now)}</span>
              <span className="whitespace-nowrap topnav:hidden">ยอดวันนี้ <strong className="text-ink">฿{baht(data.today.total)}</strong> · {data.today.bills} บิล</span>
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
        <aside className="no-print sticky top-[var(--topnav-h)] hidden h-[calc(100dvh-var(--topnav-h))] p-3 lg:flex" aria-label="ตะกร้า"><div className="surface flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">{cartBody}</div></aside>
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
      </>)}

      {paying !== null && snap && (
        <PaySheet
          key={paying}
          unsettled={unsettled}
          onPending={savePending}
          initialMode={payMode}
          boothId={data.booth.id}
          boothName={data.booth.name}
          deviceNo={offline.deviceNo}
          setDeviceNo={offline.setDeviceNo}
          takenDeviceNos={staffDeviceNo === null ? takenDeviceNos : []}
          lines={snap.lines}
          bill={snap.bill}
          subtotal={snap.subtotal}
          issues={snapIssues}
          shop={shop}
          onClose={() => setPaying(null)}
          onSold={async (r, sid) => { if (!claimOnce(handled.current, sid)) return; forgetStored(sid, snap.lines, !r.offline); unsettled.current = null; savePending(); setCart((c) => withoutBill(c, snap.lines)); setCleared(null); setPaying(null); setDone({ ...r, bill: snap.bill, submissionId: sid }); await refresh(); }}
          onFail={async () => { await refresh(); }}
          onDiscard={(sid, booked) => {
            if (!booked) thrownAway.add(sid);
            if (!claimOnce(handled.current, sid)) { if (booked) setPaying(null); return; }
            forgetStored(sid, snap.lines, !!booked); unsettled.current = null; savePending(); setCart((c) => withoutBill(c, snap.lines)); setPaying(null);
            if (booked) toast("บิลนี้เข้าระบบแล้ว ไม่ต้องเก็บซ้ำ", "ok", { label: "รับทราบ", run: () => {}, keep: true }); // found booked while this sale was being sent again: say so instead of going quiet
          }}
          saveOffline={offline.enqueue}
          isHandled={(id) => handled.current.has(id) || knownBooked.has(id) || thrownAway.has(id)}
        />
      )}

      {done && <DoneScreen done={done} onNext={() => setDone(null)} deviceNo={offline.deviceNo} boothName={initial.booth.name} boothId={initial.booth.id} />}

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

      {bills && (
        <BoothBills
          boothId={data.booth.id}
          bills={data.recent}
          voided={data.voided}
          count={data.today.bills}
          queue={offline.queue}
          onRetry={() => offline.queue.forEach((q) => offline.retry(q.submissionId))}
          onClose={closeBills}
          onVoid={async (b, reason) => {
            let r: Awaited<ReturnType<typeof voidBoothAction>>;
            try { r = await voidBoothAction(b.id, reason); } catch { return { ok: false, error: "ต่อเน็ตไม่ได้ ยังไม่รู้ว่ายกเลิกแล้วหรือยัง กดอีกครั้งได้ ระบบไม่ยกเลิกซ้ำ" }; }
            if (!r.ok) return { ok: false, error: r.error };
            await refresh();
            return { ok: true, message: r.changed ? `ยกเลิกบิล ${b.label} แล้ว` : "บิลนี้ถูกจัดการไปแล้ว" };
          }}
        />
      )}
    </>
  );
}

function CartBody({ lines, totals, shop, nextQueue, count, onQty, onClear, onPay, undo, recent, shortages, dropped }: {
  lines: { key: string; item: { id: string; name: string; trackStock: boolean; stock: number }; label: string; unit: number; qty: number }[];
  totals: { subtotal: number; discount: number; serviceAmount: number; total: number };
  shop: ShopPay; nextQueue: string; count: number; onQty: (key: string, n: number) => void; onClear: () => void; onPay: (m: "CASH" | "PROMPTPAY" | "SPLIT") => void; undo?: () => void;
  shortages: { key: string; name: string; left: number }[]; dropped: string[];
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
      {dropped.length > 0 && <p role="alert" className="mx-5 mb-1 rounded-xl bg-chili-wash px-3 py-2 text-sm font-semibold leading-normal text-chili-deep">เอาออกจากตะกร้าแล้ว เพราะตัวเลือกของ {[...new Set(dropped)].join(", ")} ถูกลบหรือเปลี่ยน — แตะเมนูเพื่อเลือกใหม่</p>}
      <ul className="min-h-0 min-w-0 shrink divide-y divide-line overflow-y-auto px-5" aria-live="polite">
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
          <button className="btn btn-brand btn-lg !px-2 whitespace-nowrap" onClick={() => onPay("CASH")} disabled={count === 0 || shortages.length > 0}>รับเงินสด<kbd aria-hidden="true" className="ml-2 hidden rounded-md bg-black/15 px-1.5 text-xs font-semibold 2xl:inline">F1</kbd></button>
          <button className="btn btn-brand btn-lg !px-2 whitespace-nowrap" onClick={() => onPay("PROMPTPAY")} disabled={count === 0 || shortages.length > 0}>รับโอน<kbd aria-hidden="true" className="ml-2 hidden rounded-md bg-black/15 px-1.5 text-xs font-semibold 2xl:inline">F2</kbd></button>
        </div>
        <button className="mx-auto mt-1 flex min-h-11 items-center whitespace-nowrap px-2 text-base font-semibold text-accent-deep underline underline-offset-2 disabled:opacity-50" onClick={() => onPay("SPLIT")} disabled={count === 0 || shortages.length > 0}>แบ่งจ่าย / หารบิล<kbd aria-hidden="true" className="ml-2 hidden rounded-md bg-paper-deep px-1.5 text-xs font-semibold text-ink-faint no-underline lg:inline">F3</kbd></button>
        <p className="mt-1 text-center text-sm text-ink-faint">ไม่มีส่งครัว ตัดแล้วขึ้นได้เลย</p>
      </div>
      {recent.length > 0 && (
        <div className="mt-auto hidden border-t border-line px-5 pb-3 pt-3 lg:block lowh:max-xl:hidden">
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
function DoneScreen({ done, onNext, deviceNo, boothName, boothId }: { done: Done; onNext: () => void; deviceNo: number | null; boothName: string; boothId: string }) {
  const [at] = useState(() => clock(new Date()));
  const [born] = useState(() => Date.now());
  const next = () => { if (Date.now() - born < 600) return; onNext(); }; // an Enter still held from the pay screen must not close this at once
  const shown = baht(done.total).length + 1; // "฿125,450" counts 8: up to 8 the big size, longer steps down, never wraps
  const cashPaid = done.paid.filter((p) => p.method === "CASH").reduce((n, p) => n + p.amount, 0);
  const received = cashPaid + done.change;
  const q = done.queueLabel.length;
  return (
    <div className="no-print fixed inset-0 z-50 grid overflow-y-auto bg-paper p-5 sm:place-items-center" role="dialog" aria-modal="true" aria-label={`รับเงินแล้ว คิว ${done.queueLabel}`}>
      <div className="mx-auto w-full max-w-md py-4 sm:min-h-0 lg:max-w-[35rem] lg:overflow-hidden lg:rounded-[28px] lg:bg-slip lg:py-0 lg:shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)] wide:max-w-[65rem] wide:grid wide:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex min-h-full min-w-0 flex-col max-sm:justify-start sm:justify-center sm:min-h-0 lg:p-8 wide:p-10">
        <div className="flex items-center gap-3">
          <span className="check-pop grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-wash text-brand"><IconCheck width={24} height={24} aria-hidden="true" /></span>
          <h1 className="min-w-0 text-[1.375rem] font-bold leading-[1.45]">รับเงินแล้ว{done.offline ? " · เก็บไว้ในเครื่อง" : ""}</h1>
          <span className="num ml-auto whitespace-nowrap text-sm text-ink-faint">{at}</span>
        </div>
        {done.note && <p role="status" className="mt-3 rounded-xl bg-mustard-wash px-3 py-2.5 text-sm font-semibold leading-[1.5] text-mustard">{done.note}</p>}
        <div className="float-in flex flex-col items-start gap-3 pb-5 pt-6" style={{ "--i": 1 } as React.CSSProperties}>
          <span className="text-sm leading-normal text-ink-soft">ยอดบิล</span>
          <span className={`num font-bold leading-none tracking-[-0.02em] whitespace-nowrap ${shown <= 8 ? "text-[3.5rem] sm:text-[5.5rem]" : shown <= 10 ? "text-[2.75rem] sm:text-[4.5rem]" : "text-4xl sm:text-6xl"}`}>฿{baht(done.total)}</span>
          <ul className="flex flex-wrap gap-2" aria-label="จ่ายด้วย">
            {done.paid.map((p) => (
              <li key={p.method} className={`num inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-base font-bold leading-[1.4] ${p.method === "CASH" ? "bg-mustard-wash text-mustard" : "bg-info-wash text-info"}`}>
                {p.method === "CASH" ? <PayIconCash /> : <IconQr width={20} height={20} aria-hidden="true" />}{p.method === "CASH" ? "เงินสด" : "โอน"}{done.paid.length > 1 && <> ฿{baht(p.amount)}</>}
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
        {done.paid.some((p) => p.method === "PROMPTPAY") && <BoothSlip boothId={boothId} orderId={done.orderId} submissionId={done.submissionId} queueLabel={done.queueLabel} />}
        {done.offline && <p className="mt-3 rounded-xl bg-mustard-wash px-4 py-2.5 text-sm font-medium leading-normal">ออฟไลน์อยู่ — บิลนี้รออยู่ในเครื่อง ส่งของให้ลูกค้าได้เลย เรียกลูกค้าด้วยเลขนี้ตลอด ไม่ต้องแปลงเป็นเลขอื่นเมื่อสัญญาณกลับมา</p>}
        {done.bill && done.bill.length > 0 && <p className="mt-3 hidden text-sm text-ink-soft lg:block wide:hidden">{done.bill.length} รายการ{deviceNo !== null ? ` · เครื่อง ${deviceNo}` : ""}</p>}
        {(done.orderId || (done.offline && done.bill)) ? <PrintBill key={done.orderId || done.queueLabel} orderId={done.orderId} boothName={boothName} offline={done.offline && done.bill ? { queueLabel: done.queueLabel, total: done.total, change: done.change, paid: done.paid, bill: done.bill } : null}>
          <button className="btn btn-brand btn-lg min-w-0 flex-1 focus:!outline-none focus-visible:!outline-none" onClick={next} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} autoFocus>ขายต่อ<kbd aria-hidden="true" className="ml-2 hidden rounded-md bg-black/15 px-1.5 text-xs font-semibold 2xl:inline">↵</kbd></button>
        </PrintBill> : <div className="mt-6 max-sm:sticky max-sm:bottom-0 max-sm:mt-auto max-sm:bg-paper max-sm:pb-1 max-sm:pt-2"><button className="btn btn-brand btn-lg min-w-0 flex-1 focus:!outline-none focus-visible:!outline-none" onClick={next} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} autoFocus>ขายต่อ<kbd aria-hidden="true" className="ml-2 hidden rounded-md bg-black/15 px-1.5 text-xs font-semibold 2xl:inline">↵</kbd></button></div>}
      </div>
      {done.bill && done.bill.length > 0 && (
        <aside className="float-in hidden min-w-0 flex-col border-l border-line p-8 wide:flex" style={{ "--i": 2 } as React.CSSProperties} aria-label="รายการในบิล">
          <h2 className="text-lg font-semibold leading-[1.4]">รายการในบิล</h2>
          <ul className="mt-2 divide-y divide-line">
            {done.bill.map((b) => (
              <li key={b.key} className="flex items-baseline justify-between gap-3 py-2.5">
                <span className="min-w-0 break-words leading-[1.5] [overflow-wrap:anywhere]">{b.name}<span className="num block text-[0.8125rem] text-ink-soft">{b.qty} ชิ้น · ฿{baht(Math.round(b.sum / b.qty))}/ชิ้น</span></span>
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

function PaySheet({ unsettled, onPending, onDiscard, initialMode, issues, boothId, boothName, deviceNo, setDeviceNo, takenDeviceNos, lines, bill, subtotal, shop, onClose, onSold, onFail, saveOffline, isHandled }: {
  unsettled: { current: { fp: string; id: string; snap: { lines: { menuItemId: string; qty: number; picks: Pick[]; unit: number }[]; bill: { key: string; name: string; qty: number; sum: number }[]; subtotal: number } } | null };
  deviceNo: number | null; setDeviceNo: (n: number) => void; takenDeviceNos: number[];
  isHandled: (submissionId: string) => boolean; // this bill was already taken out of the cart: a late answer must not bring it back
  saveOffline: (sale: Omit<OfflineSale, "ticket" | "state" | "boothId">, device: number, day: string) => string | null;
  onPending: () => void; onDiscard: (submissionId: string, booked?: boolean) => void; initialMode: "CASH" | "PROMPTPAY" | "SPLIT"; issues: string[]; boothId: string; boothName: string; lines: { menuItemId: string; qty: number; picks: Pick[]; unit: number }[]; subtotal: number; shop: ShopPay;
  bill: { key: string; name: string; qty: number; sum: number }[];
  onClose: () => void; onSold: (r: Done, submissionId: string) => Promise<void>; onFail: () => Promise<void>;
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
  // The on-screen keypad types into whichever amount field is in use: received (cash), the discount, or this person's share (split).
  const [focused, setFocused] = useState<"received" | "discount">("received");
  const [splitText, setSplitText] = useState("");
  const [flt, setFlt] = useState<{ id: number; v: number; c: string } | null>(null); // the +฿ badge that floats out of "รับมา" when a note is tapped
  const floatSeq = useRef(0);
  const wide = useSyncExternalStore((cb) => { const m = window.matchMedia("(min-width: 1024px)"); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); }, () => window.matchMedia("(min-width: 1024px)").matches, () => false);
  const target: "received" | "discount" | "split" = discountOpen && focused === "discount" ? "discount" : split ? "split" : "received";
  // typing digits works at once: the amount field is focused when the sheet opens (the on-screen pad stays; no system keyboard because the field is inputMode=none)
  useEffect(() => { document.getElementById(target === "discount" ? "discount" : target === "split" ? "split-amount" : method === "CASH" ? "received" : "x")?.focus({ preventScroll: true }); }, [target, method, discountOpen, parts.length]);
  // One id per opening of this sheet: if the response is lost and the button is pressed again, the server returns the same sale.
  const fp = JSON.stringify(lines);
  const [submissionId] = useState(() => idFor(unsettled.current, fp, () => crypto.randomUUID()));

  const badDiscount = discountText !== "" && parseBaht(discountText) === null;
  const typedDiscount = parseBaht(discountText || "0") ?? 0;
  const discount = Math.min(typedDiscount, subtotal);
  const t = useMemo(
    () => calcTotals({ lines: [{ price: subtotal, qty: 1 }], discount, serviceBp: shop.serviceBp }),
    [subtotal, discount, shop],
  );
  const received = receivedText === "" ? null : parseBaht(receivedText);
  const tooMuch = (split ? parts.some((p) => p.method === "CASH" && (p.received ?? 0) > MAX_CASH_RECEIVED) : method === "CASH" && (received ?? 0) > MAX_CASH_RECEIVED);
  const [maybeSent, setMaybeSent] = useState(() => unsettled.current?.fp === fp); const [dropAsk, setDropAsk] = useState(false);
  // Ask the server whether this bill's id was booked. Found: go straight to the received screen with what really happened.
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const askBooked = async (): Promise<"found" | "none" | "unknown"> => {
    try {
      const r = await boothSaleStatusAction(boothId, submissionId);
      if (!r.ok) return "unknown";
      if (!r.found) return "none";
      if (!alive.current) return "found"; // the sheet was closed meanwhile: the cart may be someone else's now; the page settles it
      const paid: Done["paid"] = [];
      for (const p of r.pays ?? []) { const m = p.method === "CASH" ? "CASH" : "PROMPTPAY"; const hit = paid.find((x) => x.method === m); if (hit) hit.amount += p.amount; else paid.push({ method: m, amount: p.amount }); }
      await onSold({ orderId: r.orderId ?? "", queueLabel: r.queueLabel ?? "", total: r.total ?? 0, change: r.change ?? 0, paid }, submissionId);
      return "found";
    } catch { return "unknown"; }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (unsettled.current?.fp === fp) void askBooked(); }, []);
  const dropBill = async () => {
    const r = await askBooked();
    if (r === "found") return;
    if (r === "unknown") window.alert("ถามระบบไม่ได้ บิลอาจเข้าแล้ว ดูที่หน้าบิลก่อนขายต่อ");
    onDiscard(submissionId);
  }; // an answer never arrived: the sale may exist, so only a retry with the same id is safe
  const blocked = !pending && !maybeSent && issues.length > 0; // while our own sale is being saved (or may have been) stock/price moves are our own doing
  const badReceived = !split && method === "CASH" && receivedText !== "" && parseBaht(receivedText) === null;
  const short = blocked || badReceived || badDiscount || tooMuch || (split ? (parts.length === 0 && t.total > 0) || remainingOf(t.total, parts) !== 0 : method === "CASH" && (received === null ? t.total : received) < t.total);
  const change = method === "CASH" && received !== null ? received - t.total : 0;
  const payload = method === "PROMPTPAY" && shop.promptPayId ? promptPayPayload(shop.promptPayId, t.total) : null;

  const askClose = () => { if (split && parts.length > 0 && !window.confirm("ยกเลิกยอดที่รับไว้แล้วในโหมดแบ่งจ่าย?")) return; onClose(); };
  const busy = useRef(false); // Enter held down or tapped fast must not send twice
  function confirm() {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    // remember the bill on this device BEFORE sending; it is forgotten only once the answer is known
    unsettled.current = { fp, id: submissionId, snap: { lines, bill, subtotal } };
    onPending();
    start(async () => {
     try {
      const pay = split && t.total > 0 // a bill discounted to ฿0 has nothing to split: close it as one empty cash part
        ? { payments: parts.map((p) => ({ method: p.method, amount: p.amount, ...(p.method === "CASH" ? { received: p.received } : {}) })) }
        : { method, ...(method === "CASH" ? { received: received ?? t.total } : {}) };
      const send = { boothId, submissionId, lines, expectedTotal: t.total, ...pay, ...(discount > 0 ? { discount } : {}) };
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
        if (isHandled(submissionId)) { if (alive.current && !thrownAway.has(submissionId)) onDiscard(submissionId, true); return; } // a page that was left stays silent; it is already in the system (found booked while we waited): close this sheet, clear the cart, say so
        setMaybeSent(true);
        unsettled.current = { fp, id: submissionId, snap: { lines, bill, subtotal } };
        onPending(); // remember it with the cart now: the sheet may be left by any route
        // Offline: keep the sale on this device. Goods are handed over now; the real queue number comes when it is sent.
        const cashChange = !split && method === "CASH" ? Math.max(0, (received ?? t.total) - t.total) : split ? parts.reduce((s, p) => s + (p.method === "CASH" ? Math.max(0, (p.received ?? p.amount) - p.amount) : 0), 0) : 0;
        const day = shopDayOf(Date.now());
        if (deviceNo === null) { setError("เลือกเลขเครื่องก่อน (ใช้นำหน้าเลขคิวตอนออฟไลน์)"); return; }
        const ticket = saveOffline({
          submissionId, at: Date.now(), lines, total: t.total, change: cashChange,
          ...(discount > 0 ? { discount } : {}),
          ...("payments" in pay ? { payments: pay.payments } : { method: pay.method, ...(pay.method === "CASH" ? { received: pay.received } : {}) }),
        }, deviceNo, day);
        if (ticket === null) { setError("เครื่องนี้เก็บบิลไม่ได้ (พื้นที่เต็มหรือโหมดส่วนตัว) อย่าส่งของ รอสัญญาณกลับมาก่อน"); return; }
        await onSold({ orderId: "", queueLabel: ticket, total: t.total, change: cashChange, paid: paidOf, offline: true }, submissionId);
        return;
      }
      if (!r.ok) { unsettled.current = null; onPending(); setError(r.error); await onFail(); return; }
      if (r.duplicate) { const ok = await askBooked(); if (ok === "found") return; }
      const note = r.total !== t.total ? `บิลนี้เข้าระบบไปก่อนแล้ว ยอดจริง ฿${baht(r.total)} (ไม่ใช่ ฿${baht(t.total)} ที่เห็นบนปุ่ม) ตรวจที่รายการบิล` : undefined;
      await onSold({ orderId: r.orderId, queueLabel: r.queueLabel, total: r.total, change: r.change, paid: paidOf, ...(note ? { note } : {}) }, submissionId);
     } finally { busy.current = false; }
    });
  }

  const lineCount = bill.reduce((n, b) => n + b.qty, 0);
  const left = remainingOf(t.total, parts);
  const splitChange = parts.reduce((n, x) => n + Math.max(0, x.received - x.amount), 0);
  const splitTyped = splitText === "" ? null : parseBaht(splitText);
  const splitBad = splitText !== "" && splitTyped === null;
  const used = new Set(parts.map((x) => x.method));
  const addPart = (m: SplitPart["method"]) => { const r = addSplitPart(parts, t.total, splitText, m); if (r) { setParts(r.parts); setSplitText(""); } };
  const fmt = (v: string) => (/^\d+$/.test(v) ? Number(v).toLocaleString("en-US") : v);
  const cashShort = !split && method === "CASH" && received !== null && change < 0;
  const canGo = !pending && !short && !(split && left > 0);
  // Enter confirms (a held or repeated Enter, or one that carries over from the previous screen, does nothing)
  const openedAt = useRef(0);
  useEffect(() => { openedAt.current = Date.now(); }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat || e.isComposing || Date.now() - openedAt.current < 350) return;
      if ((e.target as HTMLElement | null)?.closest("button,a")) return;
      e.preventDefault();
      if (canGo) confirm();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });
  const typeInto = (k: string) => {
    if (target === "discount") setDiscountText(typeKey(discountText, k, true));
    else if (target === "split") setSplitText(typeKey(splitText, k, false));
    else setReceivedText(typeKey(receivedText, k, false));
  };
  const ring = (on: boolean) => (on ? "shadow-[inset_0_0_0_2px_var(--color-brand),0_0_0_4px_color-mix(in_srgb,var(--color-brand)_18%,transparent)]" : "shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)]");
  const cell = "relative flex min-h-[76px] min-w-0 flex-col justify-between rounded-[14px] px-3 pb-2.5 pt-2 transition-colors duration-[180ms] lowh:max-lg:min-h-[66px] lg:min-h-[84px]";
  const kcls = "flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold leading-normal";
  const field = "num w-full min-w-0 bg-transparent text-right text-[1.875rem] font-bold leading-[1.15] !outline-none placeholder:text-[0.9375rem] placeholder:font-medium placeholder:text-ink-faint lowh:max-lg:text-[1.625rem] lg:text-[2rem]";
  const clearBtn = (onClick: () => void) => <button type="button" className="absolute right-0 top-0 grid h-11 min-w-11 place-items-center px-2.5 text-[0.8125rem] font-semibold text-accent-deep" onMouseDown={keep} onClick={onClick}>ล้าง</button>;

  const billList = (
    <>
      <ul className="divide-y divide-line">
        {bill.map((b) => (
          <li key={b.key} className="flex items-baseline gap-3 py-2.5 text-[0.9375rem] leading-[1.5]">
            <span className="num w-7 shrink-0 text-ink-faint">{b.qty}×</span>
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{b.name}</span>
            <span className="num shrink-0 whitespace-nowrap">฿{baht(b.sum)}</span>
          </li>
        ))}
      </ul>
      <dl className="num mt-1 space-y-0.5 border-t border-line pt-2 text-sm text-ink-soft">
        <div className="flex justify-between"><dt>รวมรายการ</dt><dd>฿{baht(subtotal)}</dd></div>
        {t.discount > 0 && <div className="flex justify-between"><dt>ส่วนลด</dt><dd>−฿{baht(t.discount)}</dd></div>}
        {t.serviceAmount > 0 && <div className="flex justify-between"><dt>ค่าบริการ {shop.serviceBp / 100}%</dt><dd>฿{baht(t.serviceAmount)}</dd></div>}
      </dl>
    </>
  );
  const topBar = (
    <div className="relative flex min-h-11 items-center gap-2.5">
      <button type="button" aria-label="ปิด" disabled={pending} onClick={askClose} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slip shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)]"><PayIconClose /></button>
      <h2 className="min-w-0 truncate text-[1.1875rem] font-bold leading-[1.4]">เก็บเงิน{wide && <span className="font-medium text-ink-soft"> · {boothName}</span>}</h2>
      <span className="flex-1" />
      {wide ? (
        <span className="hidden items-center gap-2 text-[0.8125rem] text-ink-faint xl:flex"><kbd className="rounded-md bg-paper-deep px-1.5 font-semibold text-ink-soft">Esc</kbd>ปิด</span>
      ) : (
        <button type="button" aria-expanded={recapOpen} onClick={() => setRecapOpen((o) => !o)} className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-xl bg-slip pl-3.5 pr-3 text-[0.9375rem] font-semibold shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)]">รายการ <span className="num font-medium text-ink-faint">{lineCount} ชิ้น</span><PayIconDown open={recapOpen} /></button>
      )}
      {!wide && recapOpen && (
        <div className="rise absolute inset-x-0 top-12 z-20 rounded-[18px] bg-slip px-4 py-3 shadow-[0_8px_28px_rgb(43_33_26/.18),0_0_0_1px_rgb(43_33_26/.08)]" role="region" aria-label="รายการในบิล">
          {billList}
        </div>
      )}
    </div>
  );
  const discountToggle = (
    <button type="button" aria-expanded={discountOpen} disabled={maybeSent} title={maybeSent ? "บิลนี้อาจเข้าระบบแล้ว แก้ส่วนลดไม่ได้" : undefined} onClick={() => { setDiscountOpen((o) => !o); setFocused("discount"); }} className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap px-1 text-[0.9375rem] font-semibold text-accent-deep ${wide ? "-ml-1" : ""}`}>
      {t.discount > 0 || discountOpen ? <PayIconPencil /> : <PayIconPlus />}{t.discount > 0 ? `ส่วนลด −฿${baht(t.discount)}` : discountOpen ? "ปิดส่วนลด" : "ใส่ส่วนลด"}
    </button>
  );
  const discountRow = discountOpen && (
    <div className={`flex min-h-14 items-center gap-2.5 rounded-[14px] p-1.5 pl-3.5 ${wide ? "mt-2 bg-paper-deep" : `bg-slip ${ring(false)}`}`}>
      <label htmlFor="discount" className="whitespace-nowrap text-[0.9375rem] font-semibold">ส่วนลด</label>
      <div className={`flex min-h-11 min-w-0 flex-1 items-center justify-end gap-1 rounded-[10px] bg-slip px-3 text-[1.375rem] font-bold ${target === "discount" ? "shadow-[inset_0_0_0_2px_var(--color-brand)]" : ""}`}>
        <span aria-hidden="true">฿</span>
        <input id="discount" className="num w-full min-w-0 bg-transparent text-right !outline-none" inputMode="none" onFocus={() => setFocused("discount")} placeholder="0"  value={discountText} onChange={(e) => setDiscountText(e.target.value)} aria-invalid={parseBaht(discountText || "0") === null} />
      </div>
      <button type="button" className="min-h-11 whitespace-nowrap px-2 text-sm font-semibold text-accent-deep" onClick={() => { setDiscountText(""); setDiscountOpen(false); setFocused("received"); }}>เอาออก</button>
    </div>
  );
  const dueEl = (
    <div className="flex items-end justify-between gap-3">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="whitespace-nowrap text-sm leading-normal text-ink-soft lowh:max-lg:text-[0.8125rem]">ยอดที่ต้องชำระ{t.discount > 0 && <s className="num ml-1.5 text-ink-faint">฿{baht(calcTotals({ lines: [{ price: subtotal, qty: 1 }], serviceBp: shop.serviceBp }).total)}</s>}</span>
        <b key={t.total} className="num rise block whitespace-nowrap text-[2.5rem] font-bold leading-[1.15] tracking-[-0.01em] lowh:max-lg:text-[2.125rem] lg:text-[3rem]">฿{baht(t.total)}</b>
      </div>
      {!wide && t.total + t.discount > 0 && discountToggle}
    </div>
  );
  const SEG = [
    { id: "CASH", label: "เงินสด", icon: <PayIconCash />, on: !split && method === "CASH", go: () => { if (split && parts.length > 0 && !window.confirm("ยกเลิกยอดที่รับไว้แล้วในโหมดแบ่งจ่าย?")) return; setSplit(false); setParts([]); setSplitText(""); setMethod("CASH"); } },
    { id: "PROMPTPAY", label: "พร้อมเพย์", icon: <IconQr width={20} height={20} aria-hidden="true" />, on: !split && method === "PROMPTPAY", go: () => { if (split && parts.length > 0 && !window.confirm("ยกเลิกยอดที่รับไว้แล้วในโหมดแบ่งจ่าย?")) return; setSplit(false); setParts([]); setSplitText(""); setMethod("PROMPTPAY"); } },
    { id: "SPLIT", label: "แบ่งจ่าย", icon: <PayIconSplit />, on: split, go: () => { if (!split) { setSplit(true); setParts([]); setSplitText(""); } } },
  ];
  const segEl = (
    <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-[14px] bg-paper-deep p-1" role="group" aria-label="วิธีชำระ">
      {SEG.map((x) => (
        <button key={x.id} type="button" aria-pressed={x.on} disabled={x.id === "SPLIT" && t.total === 0} onClick={x.go} className={`flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] px-2.5 text-[0.9375rem] leading-[1.4] transition-colors duration-150 lowh:max-lg:min-h-10 ${x.on ? "bg-slip font-bold text-ink shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)]" : "font-medium text-ink-soft"}`}>{x.icon}{x.label}</button>
      ))}
    </div>
  );

  // cash: received + change, what to hand back, notes
  const meterCash = (
    <div className="grid grid-cols-2 gap-2" aria-live="polite">
      <div className={`${cell} bg-slip ${ring(target === "received")}`}>
        <label htmlFor="received" className={`${kcls} text-ink-soft`}>รับมา</label>
        {flt && <span key={flt.id} aria-hidden="true" className="note-float pointer-events-none absolute -top-3 left-3 z-10 rounded-full px-2.5 py-0.5 text-xs font-bold text-white" style={{ background: flt.c }}>+฿{flt.v / 100}</span>}
        {clearBtn(() => { setReceivedText(""); document.getElementById("received")?.focus({ preventScroll: true }); })}
        <div className="flex items-baseline justify-end gap-0.5">
          <input id="received" className={field} inputMode="none" autoComplete="off" onFocus={() => setFocused("received")} placeholder="เว้นว่าง = รับพอดี" value={receivedText === "" ? "" : `฿${fmt(receivedText)}`} onChange={(e) => setReceivedText(e.target.value.replace(/[,฿\s]/g, ""))} aria-invalid={receivedText !== "" && received === null} />
        </div>
      </div>
      <div className={`${cell} ${cashShort ? "bg-chili-wash text-chili" : "bg-mustard-wash text-mustard"}`}>
        <span className={kcls}>{cashShort ? "ยังขาดอีก" : "เงินทอน"}</span>
        <b key={received === null ? "x" : change} className="num rise block text-right text-[1.875rem] font-bold leading-[1.15] lowh:max-lg:text-[1.625rem] lg:text-[2rem]">฿{baht(received === null ? 0 : Math.abs(change))}</b>
      </div>
    </div>
  );
  const notesEl = <PayNotes wide={wide} onExact={() => { setFocused("received"); setReceivedText(String(t.total / 100)); }} onAdd={(v, c) => { setFocused("received"); setReceivedText(String(((received ?? 0) + v) / 100)); const id = ++floatSeq.current; setFlt({ id, v, c }); setTimeout(() => setFlt((f) => (f?.id === id ? null : f)), 600); }} />;

  // split bill: what was received, what is left, this person's share
  const splitEl = (
    <div className="flex flex-col gap-2.5">
      <SplitParts parts={parts} onRemove={(i) => setParts(parts.filter((_, j) => j !== i))} />
      <div className="grid grid-cols-2 gap-2" aria-live="polite">
        <div className={`${cell} ${left <= 0 ? `col-span-2 ${"bg-mustard-wash text-mustard"}` : "bg-paper-deep"}`}>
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
      {left < 0 && <p role="alert" className="text-sm font-semibold text-chili-deep">ยอดบิลเปลี่ยน — ลบรายการที่รับแล้วแล้วเพิ่มใหม่</p>}
      {left > 0 && (
        <div role="group" aria-label="หารเท่ากัน" className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-sm font-semibold text-ink-soft">หารเท่า</span>
          {[2, 3, 4].map((n) => (
            <button key={n} type="button" aria-label={`หาร ${n} คน`} onMouseDown={keep} onClick={() => setSplitText(String(Math.ceil(t.total / n) / 100))} className="num inline-flex min-h-11 items-center gap-1 whitespace-nowrap rounded-full bg-slip px-3.5 text-[0.9375rem] shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)]"><b>{n}</b> คน</button>
          ))}
        </div>
      )}
      {left > 0 && used.has("CASH") && used.has("PROMPTPAY") && <p role="alert" className="text-sm font-semibold text-chili-deep">ใช้ครบทั้งสองวิธีแล้วแต่ยังเหลือ ฿{baht(left)} — ลบรายการที่รับไว้ แล้วเพิ่มใหม่ให้ยอดครบ</p>}
      {parts.some((x) => x.received > x.amount) && <p className="num text-sm text-ink-soft">เงินทอนรวม <b className="text-herb">฿{baht(parts.reduce((n, x) => n + (x.received - x.amount), 0))}</b></p>}
    </div>
  );
  const typedAmt = splitTyped === null ? left : Math.min(splitTyped, left);
  const cashShown = splitTyped !== null && splitTyped > left ? splitTyped : typedAmt; // cash may be handed over more than what is left: show what was typed
  const splitAdds = split && left > 0 && (
    <div className="grid grid-cols-2 gap-2">
      {(["CASH", "PROMPTPAY"] as const).map((m) => {
        const u = used.has(m);
        const dis = u || splitTyped === 0 || splitBad;
        return (
          <button key={m} type="button" disabled={dis} onClick={() => addPart(m)} className={`flex min-h-[52px] min-w-0 flex-wrap items-center justify-center gap-x-2 gap-y-0 rounded-[14px] px-2 py-1 text-base font-bold ${u ? "bg-paper-deep text-ink-faint" : `bg-slip shadow-[inset_0_0_0_1.5px_var(--color-edge)] ${m === "CASH" ? "text-mustard" : "text-info"}`} disabled:opacity-60`}>
            {m === "CASH" ? <PayIconCash /> : <IconQr width={20} height={20} aria-hidden="true" />}
            {u ? <>{m === "CASH" ? "เงินสด" : "พร้อมเพย์"} <small className="font-medium">ใช้แล้ว</small></> : <>+ {m === "CASH" ? "เงินสด" : "พร้อมเพย์"} <span className="num">฿{baht(m === "CASH" ? cashShown : typedAmt)}</span></>}
          </button>
        );
      })}
    </div>
  );

  const qrEl = (
    <div className="flex flex-1 flex-col items-center justify-center gap-2.5 py-1.5 text-center">
      {!online && <p role="alert" className="rounded-xl bg-mustard-wash px-3 py-2 text-sm font-semibold">ออฟไลน์: QR ยังใช้ได้ แต่เช็คยอดเงินเข้าในแอปธนาคารไม่ได้ ดูสลิปลูกค้าให้ชัวร์ก่อนกดยืนยัน</p>}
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
      {t.total === 0 && <p role="alert" className="text-center text-sm font-semibold text-chili-deep">ยอดสุทธิ ฿0 — เท่ากับไม่คิดเงิน ตรวจให้แน่ใจก่อนยืนยัน</p>}
      {typedDiscount > subtotal && <p role="alert" className="text-sm font-semibold text-chili-deep">ส่วนลดเกินยอดรายการ ระบบหักให้สูงสุด ฿{baht(subtotal)}</p>}
      {badDiscount && <p role="alert" className="text-center text-sm font-semibold text-chili-deep">ส่วนลดไม่ใช่ตัวเลข ล้างแล้วพิมพ์ใหม่ (ตัวเลขอารบิก 0-9 ทศนิยมไม่เกิน 2 ตำแหน่ง)</p>}
      {badReceived && <p role="alert" className="text-center text-sm font-semibold text-chili-deep">จำนวนเงินที่รับไม่ใช่ตัวเลข ล้างแล้วพิมพ์ใหม่ (ตัวเลขอารบิก 0-9)</p>}
      {maybeSent && !pending && (
        <div role="status" className="rounded-xl bg-mustard-wash px-3 py-2.5 text-sm font-semibold leading-[1.5] text-mustard">
          บิลนี้ยังไม่รู้ผลว่าเข้าระบบหรือยัง กดยืนยันได้เลย ระบบใช้รหัสเดิม ถ้าเข้าแล้วจะไม่ซ้ำ · ของที่เพิ่มทีหลังยังอยู่ในตะกร้า
          {!dropAsk
            ? <button type="button" className="btn btn-sm mt-2 block w-full" onClick={() => setDropAsk(true)}>ไม่เอาบิลนี้ ขายคนถัดไป</button>
            : <span className="mt-2 flex gap-2"><button type="button" className="btn btn-sm flex-1" onClick={() => setDropAsk(false)}>ยังไม่ทิ้ง</button><button type="button" className="btn btn-sm flex-1 !bg-chili !text-white" onClick={dropBill}>ทิ้งบิลนี้</button></span>}
        </div>
      )}
      {blocked && (
        <div role="alert" className="rounded-xl bg-chili-wash px-3 py-2.5 text-sm font-semibold text-chili-deep">
          มีการเปลี่ยนแปลงระหว่างเก็บเงิน: {issues.join(" · ")} — ปิดแล้วเปิดใหม่ให้ยอดตรงกับข้อมูลล่าสุด
          <button type="button" className="btn btn-sm mt-2 block w-full" disabled={pending} onClick={onClose}>กลับไปแก้ตะกร้า</button>
        </div>
      )}
      {error && <p role="alert" className="font-bold text-chili-deep">{error}</p>}
      {tooMuch && <p role="alert" className="text-center text-sm font-semibold text-chili-deep">เงินที่รับมากเกินไป (สูงสุด ฿{baht(MAX_CASH_RECEIVED)}) ตรวจจำนวนเงินอีกครั้ง</p>}
      {deviceNo === null && (
        <div role="group" aria-label="เลขเครื่อง" className="flex items-center gap-2 rounded-xl bg-mustard-wash py-1.5 pl-3 pr-1.5">
          <p className="shrink-0 text-[0.8125rem] font-semibold leading-[1.4]">เครื่องที่เท่าไหร่?<br /><span className="font-normal text-ink-soft">เลือกครั้งเดียว</span></p>
          <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-0.5">
            {DEVICE_NUMBERS.map((n) => <button key={n} type="button" disabled={takenDeviceNos.includes(n)} title={takenDeviceNos.includes(n) ? "เป็นเลขของพนักงานแล้ว" : undefined} className="btn btn-sm num !min-h-11 !min-w-11 shrink-0 !px-0" onClick={() => setDeviceNo(n)}>{n}</button>)}
          </div>
        </div>
      )}
    </>
  );
  const goLabel = pending ? "กำลังบันทึก…" : cashShort && !blocked ? `ยังขาดอีก ฿${baht(-change)}` : !split && method === "PROMPTPAY" ? "ได้รับเงินแล้ว" : `ยืนยันรับเงิน ฿${baht(t.total)}`;
  const goBtn = !(split && left > 0) && (
    <button type="button" onClick={confirm} disabled={!canGo} className={`flex min-h-[60px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-2xl text-lg font-bold transition-colors duration-150 lowh:max-lg:min-h-[54px] lg:min-h-16 ${canGo ? "bg-brand text-onbrand" : "bg-paper-deep text-ink-faint"}`}>
      {goLabel}
    </button>
  );
  const goEl = goBtn && <div className="sticky bottom-0 z-10 -mx-4 bg-paper px-4 pb-1 pt-1 max-lg:shadow-[0_-8px_12px_-8px_var(--color-paper)] lg:static lg:mx-0 lg:bg-transparent lg:p-0">{goBtn}</div>;
  const modeBody = split ? splitEl : method === "CASH" ? meterCash : null;
  const kbCaption = (
    <p className="mt-2 hidden text-center text-[0.8125rem] text-ink-faint lg:block"><span className="xl:hidden">แตะช่องที่จะพิมพ์ แล้วใช้แป้นนี้</span><span className="hidden xl:inline">พิมพ์ตัวเลขจากคีย์บอร์ดได้ · <kbd className="rounded-md bg-paper-deep px-1.5 font-semibold text-ink-soft">Enter</kbd> ยืนยัน</span></p>
  );
  const needsPad = split || method === "CASH" || (discountOpen && focused === "discount");
  const kh = discountOpen ? "[--kh:clamp(2.625rem,calc((100dvh-35.25rem)/4),4.375rem)] max-lg:!gap-1.5" : "[--kh:clamp(3.125rem,calc(3.5rem+(100dvh-41.5rem)*0.1556),5.25rem)]"; // the discount row takes room: shorter keys so the confirm button stays on screen
  const root = `pay relative flex h-full min-h-0 flex-col gap-2.5 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 [--bh:clamp(2.875rem,calc((100dvh-33rem)/6),3.25rem)] ${kh} lg:px-7 lg:py-5 lg:[--bh:3.75rem] lg:[--kh:4.75rem] xl:[--kh:5.25rem] lowh:max-lg:gap-2 lowh:max-lg:pt-2.5`;
  return (
    <Sheet open page bare dismissible={!pending} onClose={() => !pending && askClose()} title="เก็บเงิน · บูธ">
      {wide ? (
        <div className={root}>
          {topBar}
          <div className="flex flex-1 items-center justify-center">
            <div className={`grid w-full items-start justify-center gap-5 pb-11 ${needsPad ? "lg:grid-cols-[minmax(0,18rem)_minmax(0,21rem)_minmax(0,19rem)] xl:grid-cols-[23.75rem_25rem_22.75rem]" : "lg:grid-cols-[minmax(0,18rem)_minmax(0,24rem)] xl:grid-cols-[23.75rem_27.5rem]"}`}>
              <section aria-label="รายการในบิล" className="rounded-[18px] bg-slip px-4 pb-3 pt-3.5 shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)]">
                <h3 className="mb-1 whitespace-nowrap text-base font-bold leading-normal">รายการในบิล <span className="num font-medium text-ink-faint">{lineCount} ชิ้น</span></h3>
                {billList}
                {t.total + t.discount > 0 && discountToggle}
                {discountRow}
              </section>
              <section aria-label="ชำระเงิน" className="flex min-w-0 flex-col gap-3">
                {dueEl}{segEl}{modeBody}
                {!split && method === "CASH" && notesEl}
                {!split && method === "PROMPTPAY" && qrEl}
                {splitAdds}{warnEl}{goEl}
              </section>
              {needsPad && <section aria-label="แป้นตัวเลข"><><PayKeys dot={target === "discount"} onKey={typeInto} />{kbCaption}</></section>}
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
          {!split && method === "CASH" && !discountOpen && notesEl}
          {needsPad && <PayKeys dot={target === "discount"} onKey={typeInto} />}
          {splitAdds}
          {warnEl}
          {goEl}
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
