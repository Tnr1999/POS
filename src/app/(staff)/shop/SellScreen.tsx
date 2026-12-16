"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { OnlineBanner } from "@/components/OnlineBanner";
import { Sheet } from "@/components/Sheet";
import { Stepper } from "@/components/Stepper";
import { useToast } from "@/components/Toast";
import { IconSearch } from "@/components/icons";
import { letterOf } from "@/lib/letter";
import { baht } from "@/lib/money";
import { isLow } from "@/lib/stock";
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
  const [phoneCart, setPhoneCart] = useState(false);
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
      if (!r.ok) { setError(r.error); return; }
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

  const cats = [{ id: "all", name: "ทั้งหมด" }, ...menu.categories];

  const orderPanel = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 px-5 pb-2 pt-4">
        <h2 className="display text-xl font-semibold">ออเดอร์</h2>
        <button className="btn btn-sm" onClick={() => setPickTable(true)} aria-label={`ส่งไปที่ ${destLabel} เปลี่ยน`}>
          {destLabel} · เปลี่ยน
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5">
        {existing && existing.items.length > 0 && (
          <section aria-label="บิลเดิม" className="mb-3 rounded-xl bg-paper-deep px-3 py-2.5 text-sm">
            <p className="mb-1 flex justify-between font-semibold text-ink-soft"><span>บิลเดิม · {existing.items.length} รายการ</span><span className="num">฿{baht(existingTotal)}</span></p>
            <ul className="space-y-0.5 text-ink-soft">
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
                    <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-full bg-brand-wash text-lg font-semibold text-brand" aria-hidden="true">
                      {it.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={it.imageUrl} alt="" width={48} height={48} className="h-full w-full object-cover" />
                      ) : letterOf(it.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{it.name}</span>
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
                    <button className="mt-1 min-h-9 text-sm font-medium text-brand underline-offset-2 hover:underline" onClick={() => setNoteOpen((s) => new Set(s).add(id))}>+ หมายเหตุ</button>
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
          <button className="btn btn-pay btn-lg w-full" onClick={() => setPay(existing)}>คิดเงิน ฿{baht(existingTotal)}</button>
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
      <div className="md:grid md:grid-cols-[1fr_24rem]">
        <section className="min-w-0 px-4 pb-40 pt-5 md:px-6 md:pb-8">
          <header className="flex flex-wrap items-center gap-3">
            <h1 className="mr-auto text-2xl font-semibold md:text-3xl">สั่งอาหาร</h1>
            <div className="relative w-full sm:w-72">
              <IconSearch width={20} height={20} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-faint" />
              <input className="field !pl-12" type="search" placeholder="ค้นหาเมนู…" aria-label="ค้นหาเมนู" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </header>

          <div className="mt-4 flex gap-3 overflow-x-auto pb-1" role="tablist" aria-label="หมวดหมู่">
            {cats.map((c) => {
              const on = cat === c.id;
              return (
                <button
                  key={c.id} role="tab" aria-selected={on} onClick={() => setCat(c.id)}
                  className={`flex min-w-20 shrink-0 flex-col items-center gap-1.5 rounded-2xl px-3 py-2.5 text-sm font-medium transition-colors ${on ? "bg-brand text-onbrand shadow-sm" : "bg-slip text-ink-soft shadow-[0_0_0_1px_var(--color-line)] hover:bg-paper-deep"}`}
                >
                  <span className={`display grid h-10 w-10 place-items-center rounded-xl text-lg font-semibold ${on ? "bg-white/20" : "bg-brand-wash text-brand"}`} aria-hidden="true">{c.id === "all" ? "∗" : letterOf(c.name)}</span>
                  {c.name}
                </button>
              );
            })}
          </div>

          <h2 className="mt-6 text-lg font-semibold">เมนู <span className="font-normal text-ink-faint">· {shown.length} รายการ</span></h2>
          {menu.items.length === 0 ? (
            <p className="card mt-4 border-dashed px-4 py-10 text-center text-ink-faint">ยังไม่มีเมนู ให้เจ้าของร้านเพิ่มที่ จัดการ → เมนู</p>
          ) : shown.length === 0 ? (
            <p className="mt-8 text-center text-ink-faint">ไม่พบเมนูที่ค้นหา</p>
          ) : (
            <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {shown.map((it) => {
                const n = cart[it.id]?.qty ?? 0;
                const out = it.trackStock && it.stock <= 0;
                const maxed = it.trackStock && n >= it.stock;
                return (
                  <li key={it.id}>
                    <button
                      className={`group relative flex h-full w-full flex-col items-center gap-2 rounded-2xl bg-slip px-3 pb-4 pt-5 text-center transition-[transform,box-shadow] duration-150 ease-out active:scale-[.97] disabled:cursor-not-allowed ${n > 0 ? "shadow-[0_0_0_3px_var(--color-brand)]" : "shadow-[0_0_0_1px_var(--color-line)] hover:shadow-[0_0_0_1px_var(--color-bd)]"}`}
                      onClick={() => setQty(it.id, n + 1)}
                      disabled={out || maxed}
                      aria-label={`เพิ่ม ${it.name} ราคา ${baht(it.price)} บาท${n > 0 ? ` ในออเดอร์ ${n}` : ""}${out ? " หมดแล้ว" : ""}`}
                    >
                      <span className={`relative grid h-24 w-24 place-items-center overflow-hidden rounded-full bg-brand-wash sm:h-28 sm:w-28 ${out ? "opacity-50 grayscale" : ""}`}>
                        {it.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={it.imageUrl} alt="" loading="lazy" width={112} height={112} className="h-full w-full object-cover" />
                        ) : (
                          <span className="display text-5xl font-semibold leading-none text-brand" aria-hidden="true">{letterOf(it.name)}</span>
                        )}
                      </span>
                      {n > 0 && <span className="num absolute right-3 top-3 grid h-8 min-w-8 place-items-center rounded-full bg-accent px-2 text-base font-bold text-white" aria-hidden="true">{n}</span>}
                      {it.trackStock && (
                        <span className={`num absolute left-3 top-3 rounded-full px-2.5 py-0.5 text-xs font-semibold ${out ? "bg-ink text-paper" : isLow(it.stock) ? "bg-chili-wash text-chili-deep" : "bg-paper-deep text-ink-soft"}`}>{out ? "หมดแล้ว" : `เหลือ ${it.stock}`}</span>
                      )}
                      <span className="line-clamp-2 block min-h-[2.6em] font-medium leading-snug">{it.name}</span>
                      <span className="num display text-xl font-bold leading-none">฿{baht(it.price)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* tablet / desktop: the order sits beside the menu */}
        <aside className="no-print sticky top-0 hidden h-dvh p-4 pl-0 md:flex" aria-label="ออเดอร์"><div className="receipt flex min-h-0 flex-1 flex-col">{orderPanel}</div></aside>
      </div>

      {/* phone: a bar above the bottom nav opens the order */}
      <div className="no-print fixed inset-x-0 bottom-[4.5rem] z-30 border-t border-line bg-slip px-3 py-2 md:hidden">
        <button className="btn btn-brand btn-lg w-full justify-between" onClick={() => setPhoneCart(true)} disabled={count === 0 && !existing}>
          <span>{count === 0 ? (existing ? `ดูบิล ${destLabel}` : "ยังไม่ได้เลือก") : `ออเดอร์ ${count} ชิ้น · ${destLabel}`}</span>
          <span className="num">฿{baht(total || existingTotal)}</span>
        </button>
      </div>
      <Sheet open={phoneCart} onClose={() => setPhoneCart(false)} title="ออเดอร์">
        <div className="-mx-4 -my-4 flex min-h-[50vh] flex-col">{orderPanel}</div>
      </Sheet>

      <Sheet open={pickTable} onClose={() => setPickTable(false)} title="ส่งออเดอร์ไปที่" wide>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          <li>
            <button className={`card flex w-full flex-col items-start gap-1 p-4 text-left ${dest.kind === "takeaway" ? "!border-brand" : ""}`} onClick={() => { setDest({ kind: "takeaway" }); setPickTable(false); }}>
              <span className="display text-lg font-semibold">กลับบ้าน</span><span className="text-sm text-ink-faint">บิลใหม่</span>
            </button>
          </li>
          {data.orders.filter((o) => !o.tableId).map((o) => (
            <li key={o.id}>
              <button className={`card flex w-full flex-col items-start gap-1 p-4 text-left ${dest.kind === "order" && dest.orderId === o.id ? "!border-brand" : ""}`} onClick={() => { setDest({ kind: "order", orderId: o.id }); setPickTable(false); }}>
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
                <button className={`card flex w-full flex-col items-start gap-1 p-4 text-left ${on ? "!border-brand" : ""}`} onClick={() => { setDest({ kind: "table", tableId: t.id }); setPickTable(false); }}>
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
