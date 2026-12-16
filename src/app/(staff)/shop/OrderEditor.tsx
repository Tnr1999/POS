"use client";

import { useMemo, useState, useTransition } from "react";
import { Sheet } from "@/components/Sheet";
import { Stepper } from "@/components/Stepper";
import { useToast } from "@/components/Toast";
import { IconPlus } from "@/components/icons";
import { baht } from "@/lib/money";
import { isLow } from "@/lib/stock";
import type { Menu } from "@/server/catalog";
import { addItemsAction } from "./actions";

export type EditorTarget =
  | { kind: "table"; tableId: string; label: string }
  | { kind: "order"; orderId: string; label: string }
  | { kind: "takeaway" };

type Cart = Record<string, { qty: number; note: string }>;

/** Mounted fresh for every open (the parent keys it), so state never leaks between orders. */
export function OrderEditor({ target, menu, onClose, onDone }: { target: EditorTarget; menu: Menu; onClose: () => void; onDone: () => Promise<void> }) {
  const [cart, setCart] = useState<Cart>({});
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();
  // One id per editor session - if the network drops and staff tap send again, the server recognises the retry.
  const [submissionId] = useState(() => crypto.randomUUID());

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return menu.items.filter((i) => (cat === "all" || i.categoryId === cat || (cat === "none" && !i.categoryId)) && (!needle || i.name.toLowerCase().includes(needle)));
  }, [menu.items, q, cat]);

  const lines = Object.entries(cart).filter(([, v]) => v.qty > 0);
  const count = lines.reduce((s, [, v]) => s + v.qty, 0);
  const total = lines.reduce((s, [id, v]) => s + (menu.items.find((i) => i.id === id)?.price ?? 0) * v.qty, 0);

  function setQty(id: string, qty: number) {
    setCart((c) => ({ ...c, [id]: { note: c[id]?.note ?? "", qty: Math.max(0, qty) } }));
  }

  function send() {
    if (lines.length === 0) return;
    setError(null);
    start(async () => {
      const r = await addItemsAction({
        submissionId,
        ...(target.kind === "table" ? { tableId: target.tableId } : target.kind === "order" ? { orderId: target.orderId } : { type: "TAKEAWAY" }),
        lines: lines.map(([menuItemId, v]) => ({ menuItemId, qty: v.qty, note: v.note.trim() || null })),
      });
      if (!r.ok) { setError(r.error); return; }
      toast("ส่งเข้าครัวแล้ว");
      await onDone();
      onClose();
    });
  }

  const title = target.kind === "takeaway" ? "สั่งกลับบ้าน" : `สั่งอาหาร · ${target.label}`;
  const [showCart, setShowCart] = useState(false); // phone only: the order panel is a second view

  const orderPanel = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between px-4 pb-2 pt-3">
        <h3 className="display text-lg font-semibold">ออเดอร์ <span className="text-ink-faint">· {count} รายการ</span></h3>
        {count > 0 && <button className="btn btn-quiet btn-sm" onClick={() => setCart({})} disabled={pending}>ล้าง</button>}
      </div>
      <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto px-4">
        {lines.length === 0 && <li className="py-10 text-center text-ink-faint">แตะเมนูเพื่อเพิ่มลงออเดอร์</li>}
        {lines.map(([id, v]) => {
          const it = menu.items.find((i) => i.id === id);
          if (!it) return null;
          return (
            <li key={id} className="py-3">
              <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium leading-snug">{it.name}</span>
                  <span className="num block text-sm text-ink-faint">฿{baht(it.price)} × {v.qty} = ฿{baht(it.price * v.qty)}</span>
                </span>
                <Stepper value={v.qty} onChange={(n) => setQty(id, n)} max={it.trackStock ? it.stock : 99} label={it.name} />
              </div>
              <input
                className="field mt-2 !min-h-10 text-[.95rem]"
                placeholder="หมายเหตุ เช่น ไม่เผ็ด, ไข่ดาวสุก"
                maxLength={120}
                value={v.note}
                onChange={(e) => setCart((c) => ({ ...c, [id]: { qty: v.qty, note: e.target.value } }))}
                aria-label={`หมายเหตุ ${it.name}`}
              />
            </li>
          );
        })}
      </ul>
      <div className="space-y-3 border-t border-line px-4 py-3">
        {error && <p role="alert" className="font-bold text-chili-deep">{error}</p>}
        <div className="flex items-baseline justify-between">
          <span className="text-ink-soft">รวม</span>
          <span className="num display text-3xl font-bold">฿{baht(total)}</span>
        </div>
        <button className="btn btn-brand btn-lg w-full" onClick={send} disabled={pending || count === 0}>
          {pending ? "กำลังส่ง…" : "ส่งเข้าครัว"}
        </button>
      </div>
    </div>
  );

  const menuPane = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-3 border-b border-line px-4 py-3">
        <input type="search" className="field" placeholder="ค้นหาเมนู" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหาเมนู" />
        <div className="flex gap-2 overflow-x-auto pb-0.5" role="tablist" aria-label="หมวดหมู่">
          {[{ id: "all", name: "ทั้งหมด" }, ...menu.categories].map((c) => (
            <button key={c.id} role="tab" aria-selected={cat === c.id} onClick={() => setCat(c.id)} className="chip shrink-0">{c.name}</button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
        {items.length === 0 && <p className="py-10 text-center text-ink-faint">ไม่พบเมนูที่ค้นหา</p>}
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {items.map((it) => {
            const qty = cart[it.id]?.qty ?? 0;
            const out = it.trackStock && it.stock <= 0;
            const maxed = it.trackStock && qty >= it.stock;
            return (
              <li key={it.id}>
                <button
                  className={`group relative flex h-full w-full flex-col overflow-hidden rounded-2xl bg-slip text-left transition-[transform,box-shadow] duration-150 ease-out active:scale-[.97] disabled:cursor-not-allowed ${qty > 0 ? "shadow-[0_0_0_3px_var(--color-brand)]" : "shadow-[0_0_0_1px_var(--color-line)] hover:shadow-[0_0_0_1px_var(--color-bd)]"}`}
                  onClick={() => setQty(it.id, qty + 1)}
                  disabled={out || maxed}
                  aria-label={`เพิ่ม ${it.name} ราคา ${baht(it.price)} บาท${qty > 0 ? ` ในออเดอร์ ${qty}` : ""}${out ? " หมดแล้ว" : ""}`}
                >
                  <span className={`relative block aspect-[4/3] w-full overflow-hidden bg-brand-wash ${out ? "opacity-50 grayscale" : ""}`}>
                    {it.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={it.imageUrl} alt="" loading="lazy" width={320} height={240} className="h-full w-full object-cover" />
                    ) : (
                      <span className="display grid h-full w-full place-items-center text-5xl font-semibold leading-none text-brand" aria-hidden="true">{Array.from(it.name)[0]}</span>
                    )}
                    {qty > 0 && <span className="num absolute right-2 top-2 grid h-8 min-w-8 place-items-center rounded-full bg-accent px-2 text-base font-bold text-white" aria-hidden="true">{qty}</span>}
                    {it.trackStock && (
                      <span className={`num absolute bottom-2 left-2 rounded-full px-2.5 py-0.5 text-xs font-semibold ${out ? "bg-ink text-paper" : isLow(it.stock) ? "bg-chili-wash text-chili-deep" : "bg-slip/90 text-ink-soft"}`}>{out ? "หมดแล้ว" : `เหลือ ${it.stock}`}</span>
                    )}
                  </span>
                  <span className="flex flex-1 flex-col gap-1.5 p-3">
                    <span className="line-clamp-2 block font-medium leading-snug">{it.name}</span>
                    <span className="mt-auto flex items-center justify-between gap-2">
                      <span className="num display text-lg font-bold leading-none">฿{baht(it.price)}</span>
                      <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand text-onbrand group-disabled:opacity-40"><IconPlus width={20} height={20} /></span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );

  return (
    <Sheet open onClose={() => !pending && onClose()} title={title} wide full>
      {/* tablet / desktop: menu beside the order, like a till */}
      <div className="hidden min-h-0 flex-1 md:grid md:grid-cols-[1fr_22rem]">
        {menuPane}
        <aside className="flex min-h-0 flex-col border-l border-line" aria-label="ออเดอร์">{orderPanel}</aside>
      </div>
      {/* phone: one view at a time, with a bar to flip between them */}
      <div className="flex min-h-0 flex-1 flex-col md:hidden">
        {showCart ? orderPanel : menuPane}
        <div className="safe-b border-t border-line bg-slip px-3 pt-2">
          {showCart ? (
            <button className="btn btn-lg w-full" onClick={() => setShowCart(false)}>‹ กลับไปเลือกเมนู</button>
          ) : (
            <button className="btn btn-brand btn-lg w-full justify-between" onClick={() => setShowCart(true)} disabled={count === 0}>
              <span>{count === 0 ? "ยังไม่ได้เลือก" : `ดูออเดอร์ ${count} รายการ`}</span>
              <span className="num">฿{baht(total)}</span>
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
