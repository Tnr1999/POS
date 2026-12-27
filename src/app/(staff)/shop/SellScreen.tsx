"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { OnlineBanner } from "@/components/OnlineBanner";
import { SlipPendingBar } from "@/components/SlipPendingBar";
import { CategoryTiles, MenuCard, menuGridClass } from "@/components/pos/MenuCard";
import { Sheet } from "@/components/Sheet";
import { Stepper } from "@/components/Stepper";
import { useToast } from "@/components/Toast";
import { IconBag, IconSearch } from "@/components/icons";
import { baht } from "@/lib/money";
import { useLive } from "@/lib/useLive";
import type { Menu } from "@/server/catalog";
import type { BoardData, BoardOrder } from "@/server/live";
import { CheckoutSheet, type ShopPay } from "./CheckoutSheet";
import { addItemsAction, closeEmptyTableAction } from "./actions";
import { TableQrSheet } from "./TableQrSheet";

type Initial = BoardData & { v: string };
type Dest = { kind: "takeaway" } | { kind: "table"; tableId: string } | { kind: "order"; orderId: string };
const STATUS_TH: Record<string, string> = { PENDING: "รอทำ", PREPARING: "กำลังทำ", READY: "พร้อมเสิร์ฟ", SERVED: "เสิร์ฟแล้ว" };
type Cart = Record<string, { qty: number; note: string }>;

/**
 * The restaurant's till: pick dishes from the grid, choose where the order goes (a table or takeaway)
 * and send it to the kitchen. A table that already has a bill shows it above the new items,
 * and can be paid from here.
 */
export function SellScreen({ initial, menu, shop, start }: { initial: Initial; menu: Menu; shop: ShopPay; start: Dest }) {
  const { data, stale, refresh } = useLive<Initial>("/api/live/pos", initial);
  const toast = useToast();
  const router = useRouter();
  const [dest, setDest] = useState<Dest>(start);
  const [cart, setCart] = useState<Cart>({});
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const [noteOpen, setNoteOpen] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [phoneCart, setPhoneCart] = useState(false);
  const [sentOpen, setSentOpen] = useState(true);
  const [pay, setPay] = useState<BoardOrder | null>(null);
  const [payNext, setPayNext] = useState<string | null>(null); // an order just created that should open the checkout
  // One id per attempt: if the network drops and staff tap send again, the server recognises the retry.
  const submission = useRef(crypto.randomUUID());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id); }, []);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => { // "/" jumps to the search box (matched by physical key so a Thai layout works too)
    const h = (e: KeyboardEvent) => { const el = e.target as HTMLElement | null; if (e.code === "Slash" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !(el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) && !document.querySelector("dialog[open]")) { e.preventDefault(); searchRef.current?.focus(); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);
  const paid = useRef(false); // once this bill is paid, closing the checkout returns to the floor plan

  // The open bill of where we are sending to (if any). A bill closed on another device just drops away.
  const existing: BoardOrder | null =
    dest.kind === "table" ? data.orders.find((o) => o.tableId === dest.tableId) ?? null
    : dest.kind === "order" ? data.orders.find((o) => o.id === dest.orderId) ?? null
    : null;
  const tableName = dest.kind === "table" ? data.tables.find((t) => t.id === dest.tableId)?.name : null;
  // the table this bill is on and its open sitting (the QR belongs to it)
  const tableId = dest.kind === "table" ? dest.tableId : existing?.tableId ?? null;
  const tbl = tableId ? data.tables.find((t) => t.id === tableId) ?? null : null;
  const [qrOpen, setQrOpen] = useState(false);
  const destLabel = existing?.tableName ?? tableName ?? (existing ? `กลับบ้าน #${existing.no}` : "กลับบ้าน");

  // A bill we just created opens its checkout as soon as it shows up (a snapshot, so the amount can't move under the cashier).
  const arrived = payNext ? data.orders.find((x) => x.id === payNext) : undefined;
  if (arrived) { setPay(arrived); setPayNext(null); }

  const byId = useMemo(() => new Map(menu.items.map((i) => [i.id, i])), [menu.items]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return menu.items.filter((i) => (cat === "all" || i.categoryId === cat || (cat === "none" && !i.categoryId)) && (!needle || i.name.toLowerCase().includes(needle)));
  }, [menu.items, q, cat]);
  const catCounts = useMemo(() => { const m: Record<string, number> = { all: menu.items.length }; for (const i of menu.items) if (i.categoryId) m[i.categoryId] = (m[i.categoryId] ?? 0) + 1; return m; }, [menu.items]);

  const lines = Object.entries(cart).filter(([id, v]) => v.qty > 0 && byId.has(id));
  const count = lines.reduce((s, [, v]) => s + v.qty, 0);
  const total = lines.reduce((s, [id, v]) => s + (byId.get(id)?.price ?? 0) * v.qty, 0);
  const seated = existing ? Math.max(0, Math.round((now - new Date(existing.createdAt).getTime()) / 60000)) : null;
  const existingTotal = existing ? existing.items.reduce((s, i) => s + i.price * i.qty, 0) : 0;

  const setQty = (id: string, qty: number) => {
    setError(null);
    setCart((c) => ({ ...c, [id]: { note: c[id]?.note ?? "", qty: Math.max(0, qty) } }));
  };

  function send(thenPay: boolean) {
    if (lines.length === 0) return;
    setError(null);
    startTransition(async () => {
      const target =
        dest.kind === "table" ? (existing ? { orderId: existing.id } : { tableId: dest.tableId })
        : dest.kind === "order" ? { orderId: dest.orderId }
        : { type: "TAKEAWAY" as const };
      const r = await addItemsAction({
        submissionId: submission.current,
        ...target,
        lines: lines.map(([menuItemId, v]) => ({ menuItemId, qty: v.qty, note: v.note.trim() || null })),
      });
      // the phone bar has no room for the message: open the order sheet, where it shows
      if (!r.ok) { setError(r.error); if (window.matchMedia("(max-width: 767px)").matches) setPhoneCart(true); return; }
      submission.current = crypto.randomUUID();
      setCart({});
      setNoteOpen(new Set());
      setPhoneCart(false);
      toast("ส่งเข้าครัวแล้ว");
      // Keep adding to the same bill next time (a takeaway becomes "that bill").
      if (dest.kind === "takeaway") setDest({ kind: "order", orderId: r.orderId });
      await refresh(); // open the checkout only on the fresh bill, never on the old data of a table that already had one
      if (thenPay) setPayNext(r.orderId);
    });
  }

  const nothingOrdered = !existing || existing.items.length === 0;
  function closeEmptyTable() {
    if (!tbl || !window.confirm(`ปิด${tbl.name}?\nยังไม่มีรายการ QR ใบนี้จะใช้ไม่ได้`)) return;
    startTransition(async () => {
      const r = await closeEmptyTableAction(tbl.id).catch(() => null);
      if (!r) { setError("เน็ตหลุด ลองอีกครั้ง"); return; }
      if (!r.ok) { setError(r.error); return; }
      toast(`${tbl.name} ว่างแล้ว ใบ QR ใช้ไม่ได้แล้ว`);
      router.push("/shop");
    });
  }

  const orderPanel = (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
      <div className="px-5 pb-2 pt-4">
        <h2 className="display min-w-0 truncate text-xl font-bold leading-[1.45]">{destLabel}{existing && <span className="num font-bold"> · บิล #{existing.no}</span>}</h2>
      </div>

      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-5">
        {lines.length === 0 ? (
          <p className="py-12 text-center text-ink-faint">แตะเมนูเพื่อเพิ่มลงออเดอร์</p>
        ) : (
          <>
            <p className="pb-1 text-sm font-semibold text-brand">รายการใหม่ · {count}</p>
            <ul className="divide-y divide-line">
            {lines.map(([id, v]) => {
              const it = byId.get(id)!;
              const open = noteOpen.has(id) || v.note !== "";
              return (
                <li key={id} className="py-3">
                  <div className="flex items-center gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 break-words font-medium [overflow-wrap:anywhere]">{it.name}</span>
                      {v.note !== "" && <span className="block text-sm font-semibold text-brand [overflow-wrap:anywhere]">หมายเหตุ: {v.note}</span>}
                      <span className="num block text-sm text-ink-faint">฿{baht(it.price)}</span>
                    </span>
                    <Stepper value={v.qty} onChange={(n) => setQty(id, n)} max={it.trackStock ? it.stock : 99} label={it.name} />
                  </div>
                  {open ? (
                    <input
                      className="field mt-2 !min-h-10 text-[.95rem]"
                      placeholder="หมายเหตุ เช่น ไม่เผ็ด, ไข่ดาวสุก"
                      maxLength={120}
                      value={v.note}
                      onChange={(e) => setCart((c) => ({ ...c, [id]: { qty: v.qty, note: e.target.value } }))}
                      aria-label={`หมายเหตุ ${it.name}`}
                    />
                  ) : (
                    <button className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-brand underline underline-offset-2" onClick={() => setNoteOpen((s) => new Set(s).add(id))}>หมายเหตุ</button>
                  )}
                </li>
              );
            })}
            </ul>
          </>
        )}
        {existing && existing.items.length > 0 && (
          <section aria-label="บิลเดิม" className="mt-3 text-sm">
            <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 font-semibold text-brand" aria-expanded={sentOpen} onClick={() => setSentOpen((o) => !o)}>
              <span>ส่งเข้าครัวแล้ว · {existing.items.length} รายการ</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`transition-transform ${sentOpen ? "rotate-180" : ""}`}><path d="m6 9 6 6 6-6" /></svg>
            </button>
            <ul className={`divide-y divide-line ${sentOpen ? "" : "hidden"}`}>
              {existing.items.map((i) => (
                <li key={i.id} className="flex items-center gap-2 py-2.5"><span className="min-w-0 flex-1 leading-[1.45] [overflow-wrap:anywhere]">{i.qty} × {i.name}</span><span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${i.status === "READY" ? "bg-herb-wash text-herb" : i.status === "SERVED" ? "bg-paper-deep text-ink-soft" : "bg-sun-wash text-mustard"}`}>{STATUS_TH[i.status] ?? ""}</span><span className="num w-16 shrink-0 text-right">฿{baht(i.price * i.qty)}</span></li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className="space-y-3 border-t border-line px-5 py-4">
        {error && <p role="alert" className="font-bold text-chili-deep">{error}</p>}
        {tbl?.session && nothingOrdered && count === 0 && (
          <button type="button" className="btn btn-quiet w-full underline underline-offset-4" onClick={closeEmptyTable} disabled={pending}>ปิดโต๊ะ เปิดผิด</button>
        )}
        <dl className="space-y-1 text-sm">
          <div className="flex items-baseline justify-between"><dt className="text-ink-soft">รวมทั้งบิล{shop.serviceBp > 0 ? " (ยังไม่รวมค่าบริการ)" : ""}</dt><dd className="num display text-2xl font-bold">฿{baht(total + existingTotal)}</dd></div>
        </dl>
        <div className="grid grid-cols-2 gap-3">
          {count > 0 ? (
            <button className="btn btn-lg w-full" onClick={() => send(true)} disabled={pending}>ส่งและคิดเงิน</button>
          ) : (
            <button className="btn btn-lg w-full" onClick={() => existing && setPay(existing)} disabled={!existing || existingTotal <= 0}>คิดเงิน</button>
          )}
          <button className="btn btn-brand btn-lg w-full whitespace-nowrap" onClick={() => send(false)} disabled={pending || count === 0}>
            {pending ? "กำลังส่ง…" : `ส่งเข้าครัว ฿${baht(total)}`}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* a full-screen till: no side menu here; the back button returns to the floor plan */}
      <div className="no-print fixed inset-0 z-40 flex flex-col bg-paper">
        <OnlineBanner stale={stale} />
        <SlipPendingBar side="SHOP" />
        <header className="flex shrink-0 items-center gap-3 border-b border-line bg-slip px-4 py-2.5 lg:px-5">
          <button type="button" className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[14px] border border-edge bg-slip px-3.5 text-[0.9375rem] font-bold" onClick={() => router.push("/shop")} aria-label={`${destLabel} กลับผังโต๊ะ`}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
            <span className="max-sm:sr-only">ผังโต๊ะ</span>
          </button>
          <h1 className="min-w-0 truncate text-lg font-bold leading-[1.4]">{destLabel}{seated !== null && existing?.tableId && <span className="num ml-2 text-sm font-normal text-ink-soft max-sm:block max-sm:ml-0">นั่งมา {seated} นาที</span>}</h1>
          {tbl?.session && <button type="button" className="btn btn-sm shrink-0 whitespace-nowrap" onClick={() => setQrOpen(true)} aria-label={`QR ${tbl.name}`}>QR</button>}
          <div className="relative ml-auto min-w-0 max-w-[32rem] flex-1 max-sm:hidden">
            <IconSearch width={20} height={20} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-faint" />
            <input ref={searchRef} className="field !rounded-full !border-edge !bg-slip !pl-12 !pr-12" type="search" placeholder="ค้นหาเมนู…" aria-label="ค้นหาเมนู" value={q} onChange={(e) => setQ(e.target.value)} />
            <kbd aria-hidden="true" className="absolute right-4 top-1/2 hidden -translate-y-1/2 rounded-md bg-paper-deep px-2 text-xs font-semibold text-ink-soft lg:block">/</kbd>
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          <section className="min-w-0 flex-1 overflow-y-auto px-4 pb-28 pt-3 lg:px-5 lg:pb-8">
            <div className="relative mb-3 sm:hidden">
              <IconSearch width={20} height={20} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-faint" />
              <input className="field !rounded-full !border-edge !bg-slip !pl-12" type="search" placeholder="ค้นหาเมนู…" aria-label="ค้นหาเมนู" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <CategoryTiles categories={menu.categories} value={cat} onChange={setCat} counts={catCounts} />

            <h2 className="sr-only">เมนู · {shown.length} รายการ</h2>
            {menu.items.length === 0 ? (
              <p className="card mt-4 border-dashed px-4 py-10 text-center text-ink-faint">ยังไม่มีเมนู ให้เจ้าของร้านเพิ่มที่ จัดการ → เมนู</p>
            ) : shown.length === 0 ? (
              <p className="mt-8 text-center text-ink-faint">ไม่พบเมนูที่ค้นหา</p>
            ) : (
              <ul className={`mt-3 ${menuGridClass(true)} max-sm:!grid-cols-2`}>
                {shown.map((it) => {
                  const n = cart[it.id]?.qty ?? 0;
                  return <li key={it.id}><MenuCard cafe photo item={it} categories={menu.categories} qty={n} maxed={it.trackStock && n >= it.stock} onAdd={() => setQty(it.id, n + 1)} /></li>;
                })}
              </ul>
            )}
          </section>

          {/* tablet / desktop: the order sits beside the menu */}
          <aside className="hidden w-[min(26rem,36vw)] shrink-0 border-l border-line bg-slip lg:flex" aria-label="ออเดอร์"><div className="flex min-h-0 min-w-0 flex-1 flex-col">{orderPanel}</div></aside>
        </div>
      </div>

      {/* phone: a bar above the bottom nav opens the order */}
      {(count > 0 || existing) && (
      <div className="no-print fixed inset-x-0 bottom-0 z-[45] flex items-center gap-3 border-t border-line bg-slip px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 sm:px-4 lg:hidden">
        {count === 0 && existing ? (
          <>
            <button className="min-h-12 min-w-0 flex-1 text-left" onClick={() => setPhoneCart(true)} aria-label="ดูออเดอร์">
              <span className="block truncate text-sm text-ink-soft"><strong className="font-semibold text-ink">{destLabel}</strong> · บิลเดิม</span>
              <span className="num display block text-2xl font-bold leading-tight">฿{baht(existingTotal)}</span>
            </button>
            {existingTotal > 0 && <button className="btn btn-brand btn-lg shrink-0" onClick={() => setPay(existing)}>คิดเงิน</button>}
          </>
        ) : (
          <>
            <button type="button" className="relative grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-paper-deep" onClick={() => setPhoneCart(true)} aria-label={`ดูออเดอร์ ${destLabel} ${count} ชิ้น`}>
              <IconBag width={24} height={24} aria-hidden="true" />
              <span className="num absolute -right-1.5 -top-1.5 grid h-6 min-w-6 place-items-center rounded-full bg-brand px-1.5 text-sm font-bold text-onbrand">{count}</span>
            </button>
            <button className="btn btn-brand btn-lg min-w-0 flex-1 !justify-between !px-5" onClick={() => { send(false); setPhoneCart(false); }} disabled={pending || count === 0}>
              <span className="whitespace-nowrap">{pending ? "กำลังส่ง…" : "ส่งเข้าครัว"}</span>
              <span className="num display whitespace-nowrap text-2xl font-bold">฿{baht(total)}</span>
            </button>
          </>
        )}
      </div>
      )}
      <Sheet side open={phoneCart} onClose={() => setPhoneCart(false)} title="ออเดอร์">
        <div className="-mx-4 -my-4 flex min-h-[50vh] flex-col">{orderPanel}</div>
      </Sheet>

      {qrOpen && tbl && <TableQrSheet table={tbl} session={tbl.session} onChanged={() => void refresh()} onClose={() => setQrOpen(false)} />}

      {pay && (
        <CheckoutSheet
          key={pay.id}
          order={pay}
          latest={data.orders.find((o) => o.id === pay.id) ?? null}
          shop={shop}
          onClose={() => { setPay(null); if (paid.current) router.push("/shop"); }}
          onPaid={async () => { paid.current = true; await refresh(); }}
          doneLabel="กลับผังโต๊ะ"
        />
      )}
    </>
  );
}
