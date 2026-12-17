"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { OnlineBanner } from "@/components/OnlineBanner";
import { CategoryTiles, MenuCard, ViewToggle, menuGridClass, useMenuView } from "@/components/pos/MenuCard";
import { Sheet } from "@/components/Sheet";
import { Stepper } from "@/components/Stepper";
import { useToast } from "@/components/Toast";
import { IconSearch } from "@/components/icons";
import { ItemIcon } from "@/components/FoodIcon";
import { baht } from "@/lib/money";
import { useLive } from "@/lib/useLive";
import type { Menu } from "@/server/catalog";
import type { BoardData, BoardOrder } from "@/server/live";
import { CheckoutSheet, type ShopPay } from "./CheckoutSheet";
import { addItemsAction } from "./actions";

type Initial = BoardData & { v: string };
type Dest = { kind: "takeaway" } | { kind: "table"; tableId: string } | { kind: "order"; orderId: string };
type Cart = Record<string, { qty: number; note: string }>;

/**
 * The restaurant's till: pick dishes from the grid, choose where the order goes (a table or takeaway)
 * and send it to the kitchen. A table that already has a bill shows it above the new items,
 * and can be paid from here.
 */
export function SellScreen({ initial, menu, shop, start }: { initial: Initial; menu: Menu; shop: ShopPay; start: Dest }) {
  const { data, stale, refresh } = useLive<Initial>("/api/live/pos", initial);
  const toast = useToast();
  const [dest, setDest] = useState<Dest>(start);
  const [cart, setCart] = useState<Cart>({});
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const [noteOpen, setNoteOpen] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [pickTable, setPickTable] = useState(false);
  // On the phone bar "send" is one tap, so it must know where it goes: until a table / takeaway is chosen it opens the chooser instead.
  const [chosen, setChosen] = useState(start.kind !== "takeaway");
  const [phoneCart, setPhoneCart] = useState(false);
  const [sentOpen, setSentOpen] = useState(false);
  const [pay, setPay] = useState<BoardOrder | null>(null);
  const [payNext, setPayNext] = useState<string | null>(null); // an order just created that should open the checkout
  // One id per attempt: if the network drops and staff tap send again, the server recognises the retry.
  const submission = useRef(crypto.randomUUID());

  // The open bill of where we are sending to (if any). A bill closed on another device just drops away.
  const existing: BoardOrder | null =
    dest.kind === "table" ? data.orders.find((o) => o.tableId === dest.tableId) ?? null
    : dest.kind === "order" ? data.orders.find((o) => o.id === dest.orderId) ?? null
    : null;
  const tableName = dest.kind === "table" ? data.tables.find((t) => t.id === dest.tableId)?.name : null;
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
  const view = useMenuView(menu.items);

  const lines = Object.entries(cart).filter(([id, v]) => v.qty > 0 && byId.has(id));
  const count = lines.reduce((s, [, v]) => s + v.qty, 0);
  const total = lines.reduce((s, [id, v]) => s + (byId.get(id)?.price ?? 0) * v.qty, 0);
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
      if (thenPay) setPayNext(r.orderId);
      await refresh();
    });
  }

  const orderPanel = (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
      <div className="px-5 pb-2 pt-4">
        <div className="flex items-center gap-2">
          <button className="display -ml-1.5 flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg px-1.5 text-xl font-bold hover:bg-paper-deep" onClick={() => setPickTable(true)} aria-label={`ส่งไปที่ ${destLabel} เปลี่ยน`}>
            <span className="truncate">{destLabel}</span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-ink-faint"><path d="m6 9 6 6 6-6" /></svg>
          </button>
          {existing && <span className="num ml-auto shrink-0 text-sm text-ink-faint">บิล #{existing.no}</span>}
        </div>
        <div className="seg mt-2 !flex w-full" role="group" aria-label="ส่งไปที่">
          <button type="button" aria-pressed={dest.kind === "table"} className="flex-1 justify-center" onClick={() => setPickTable(true)}>ที่ร้าน</button>
          <button type="button" aria-pressed={dest.kind !== "table"} className="flex-1 justify-center" onClick={() => { setDest({ kind: "takeaway" }); setChosen(true); }}>กลับบ้าน</button>
        </div>
      </div>

      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-5">
        {existing && existing.items.length > 0 && (
          <section aria-label="บิลเดิม" className="mb-3 rounded-xl bg-paper-deep px-3 text-sm">
            <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 font-semibold text-ink-soft" aria-expanded={sentOpen} onClick={() => setSentOpen((o) => !o)}>
              <span>ส่งแล้ว · {existing.items.length} รายการ</span>
              <span className="flex items-center gap-1.5"><span className="num">฿{baht(existingTotal)}</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`transition-transform ${sentOpen ? "rotate-180" : ""}`}><path d="m6 9 6 6 6-6" /></svg></span>
            </button>
            <ul className={`space-y-0.5 pb-2.5 text-ink-soft ${sentOpen ? "" : "hidden"}`}>
              {existing.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-2"><span className="min-w-0 truncate">{i.qty}× {i.name}</span><span className="num">{baht(i.price * i.qty)}</span></li>
              ))}
            </ul>
          </section>
        )}

        {lines.length === 0 ? (
          <p className="py-12 text-center text-ink-faint">แตะเมนูเพื่อเพิ่มลงออเดอร์</p>
        ) : (
          <ul className="divide-y divide-line">
            {lines.map(([id, v]) => {
              const it = byId.get(id)!;
              const open = noteOpen.has(id) || v.note !== "";
              return (
                <li key={id} className="py-3">
                  <div className="flex items-center gap-3">
                    <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-2xl bg-sun-wash text-brand" aria-hidden="true">
                      {it.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={it.imageUrl} alt="" width={48} height={48} className="h-full w-full object-cover" />
                      ) : <ItemIcon item={it} categories={menu.categories} width={28} height={28} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 break-words font-medium [overflow-wrap:anywhere]">{it.name}</span>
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
                    <button className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-brand underline-offset-2 hover:underline" onClick={() => setNoteOpen((s) => new Set(s).add(id))}>+ หมายเหตุ</button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="space-y-3 border-t border-line px-5 py-4">
        {error && <p role="alert" className="font-bold text-chili-deep">{error}</p>}
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between text-ink-soft"><dt>รายการใหม่ · {count} ชิ้น</dt><dd className="num">฿{baht(total)}</dd></div>
          {existing && <div className="flex justify-between text-ink-soft"><dt>บิลเดิม</dt><dd className="num">฿{baht(existingTotal)}</dd></div>}
          <div className="flex items-baseline justify-between pt-1"><dt className="text-base font-semibold">รวมทั้งบิล</dt><dd className="num display text-3xl font-bold">฿{baht(total + existingTotal)}</dd></div>
          {shop.serviceBp > 0 && <p className="text-xs text-ink-faint">ยังไม่รวมค่าบริการ {shop.serviceBp / 100}% (คิดตอนเก็บเงิน)</p>}
        </dl>
        <button className="btn btn-brand btn-lg w-full" onClick={() => send(false)} disabled={pending || count === 0}>
          {pending ? "กำลังส่ง…" : `ส่งเข้าครัว ฿${baht(total)}`}
        </button>
        {existing && existingTotal > 0 && count === 0 && (
          <button className="btn btn-brand btn-lg w-full" onClick={() => setPay(existing)}>คิดเงิน ฿{baht(existingTotal)}</button>
        )}
        {!existing && dest.kind === "takeaway" && count > 0 && (
          <button className="btn btn-lg w-full" onClick={() => send(true)} disabled={pending}>ส่งเข้าครัวและคิดเงินเลย</button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <OnlineBanner stale={stale} />
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_min(21.25rem,40vw)] 2xl:grid-cols-[minmax(0,1fr)_clamp(340px,22vw,420px)]">
        <section className="min-w-0 px-4 pb-[calc(var(--nav-h)+6rem)] pt-3 lg:px-6 lg:pb-8 short:pb-24 short:pt-3">
          <header className="flex flex-wrap items-center gap-3">
            <h1 className="mr-auto text-2xl font-semibold max-sm:sr-only lg:text-3xl short:sr-only">สั่งอาหาร</h1>
            <div className="relative min-w-0 flex-1 basis-36 sm:w-72 sm:flex-none">
              <IconSearch width={20} height={20} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-faint" />
              <input className="field !rounded-full !pl-12" type="search" placeholder="ค้นหาเมนู…" aria-label="ค้นหาเมนู" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            {view.hasImages && <ViewToggle photo={view.photo} setView={view.setView} />}
          </header>

          <div className="mt-3"><CategoryTiles categories={menu.categories} value={cat} onChange={setCat} counts={catCounts} /></div>

          <h2 className="mt-4 text-base font-semibold max-sm:sr-only">เมนู <span className="font-normal text-ink-faint">· {shown.length} รายการ</span></h2>
          {menu.items.length === 0 ? (
            <p className="card mt-4 border-dashed px-4 py-10 text-center text-ink-faint">ยังไม่มีเมนู ให้เจ้าของร้านเพิ่มที่ จัดการ → เมนู</p>
          ) : shown.length === 0 ? (
            <p className="mt-8 text-center text-ink-faint">ไม่พบเมนูที่ค้นหา</p>
          ) : (
            <ul className={`mt-3 ${menuGridClass(view.photo)}`}>
              {shown.map((it) => {
                const n = cart[it.id]?.qty ?? 0;
                return <li key={it.id}><MenuCard cafe photo={view.photo} item={it} categories={menu.categories} qty={n} maxed={it.trackStock && n >= it.stock} onAdd={() => setQty(it.id, n + 1)} /></li>;
              })}
            </ul>
          )}
        </section>

        {/* tablet / desktop: the order sits beside the menu */}
        <aside className="no-print sticky top-0 hidden h-dvh border-l border-line bg-slip lg:flex" aria-label="ออเดอร์"><div className="flex min-h-0 min-w-0 flex-1 flex-col">{orderPanel}</div></aside>
      </div>

      {/* phone: a bar above the bottom nav opens the order */}
      {(count > 0 || existing) && (
      <div className="no-print fixed inset-x-0 bottom-[var(--nav-h)] z-30 flex items-center gap-3 border-t border-line bg-slip px-3 py-2 sm:px-4 lg:hidden short:bottom-0 short:left-16">
        <button className="min-h-12 min-w-0 flex-1 text-left" onClick={() => setPhoneCart(true)} disabled={count === 0 && !existing} aria-label="ดูออเดอร์">
          <span className="block truncate text-sm text-ink-soft">
            {chosen || existing ? <strong className="font-semibold text-ink">{destLabel}</strong> : <strong className="font-semibold text-chili-deep">ยังไม่เลือกโต๊ะ</strong>} · {count === 0 ? (existing ? "บิลเดิม" : "ยังไม่ได้เลือก") : `${count} ชิ้น`}
          </span>
          <span className="num display block text-2xl font-bold leading-tight">฿{baht(count === 0 ? existingTotal : total)}</span>
        </button>
        {count === 0 && existing && existingTotal > 0 ? (
          <button className="btn btn-brand btn-lg shrink-0" onClick={() => setPay(existing)}>คิดเงิน</button>
        ) : chosen || existing ? (
          <button className="btn btn-brand btn-lg shrink-0 sm:min-w-[12.5rem]" onClick={() => { send(false); setPhoneCart(false); }} disabled={pending || count === 0}>{pending ? "กำลังส่ง…" : "ส่งเข้าครัว"}</button>
        ) : (
          <button className="btn btn-brand btn-lg shrink-0 sm:min-w-[12.5rem]" onClick={() => setPickTable(true)} disabled={count === 0}>เลือกโต๊ะ</button>
        )}
      </div>
      )}
      <Sheet side open={phoneCart} onClose={() => setPhoneCart(false)} title="ออเดอร์">
        <div className="-mx-4 -my-4 flex min-h-[50vh] flex-col">{orderPanel}</div>
      </Sheet>

      <Sheet open={pickTable} onClose={() => setPickTable(false)} title="ส่งออเดอร์ไปที่" wide>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          <li>
            <button className={`card flex w-full flex-col items-start gap-1 p-4 text-left ${dest.kind === "takeaway" ? "!border-brand" : ""}`} onClick={() => { setDest({ kind: "takeaway" }); setChosen(true); setPickTable(false); }}>
              <span className="display text-lg font-semibold">กลับบ้าน</span><span className="text-sm text-ink-faint">บิลใหม่</span>
            </button>
          </li>
          {data.orders.filter((o) => !o.tableId).map((o) => (
            <li key={o.id}>
              <button className={`card flex w-full flex-col items-start gap-1 p-4 text-left ${dest.kind === "order" && dest.orderId === o.id ? "!border-brand" : ""}`} onClick={() => { setDest({ kind: "order", orderId: o.id }); setChosen(true); setPickTable(false); }}>
                <span className="display text-lg font-semibold">กลับบ้าน #{o.no}</span>
                <span className="num text-sm text-chili-deep">บิลค้าง ฿{baht(o.items.reduce((s, i) => s + i.price * i.qty, 0))}</span>
              </button>
            </li>
          ))}
          {data.tables.map((t) => {
            const o = data.orders.find((x) => x.tableId === t.id);
            const on = dest.kind === "table" && dest.tableId === t.id;
            return (
              <li key={t.id}>
                <button className={`card flex w-full flex-col items-start gap-1 p-4 text-left ${on ? "!border-brand" : ""}`} onClick={() => { setDest({ kind: "table", tableId: t.id }); setChosen(true); setPickTable(false); }}>
                  <span className="display text-lg font-semibold">{t.name}</span>
                  {o ? <span className="num text-sm text-chili-deep">มีบิล ฿{baht(o.items.reduce((s, i) => s + i.price * i.qty, 0))}</span> : <span className="text-sm text-ink-faint">ว่าง</span>}
                </button>
              </li>
            );
          })}
        </ul>
        {data.tables.length === 0 && <p className="mt-4 text-sm text-ink-faint">ยังไม่มีโต๊ะ เจ้าของร้านเพิ่มได้ที่ จัดการ → โต๊ะและ QR</p>}
      </Sheet>

      {pay && (
        <CheckoutSheet
          key={pay.id}
          order={pay}
          latest={data.orders.find((o) => o.id === pay.id) ?? null}
          shop={shop}
          onClose={() => setPay(null)}
          onPaid={async () => { await refresh(); setDest({ kind: "takeaway" }); }}
        />
      )}
    </>
  );
}
