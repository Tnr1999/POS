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

  return (
    <Sheet
      open
      onClose={() => !pending && onClose()}
      title={title}
      wide
      footer={
        <div className="space-y-2">
          {error && <p role="alert" className="font-bold text-chili-deep">{error}</p>}
          <div className="flex items-center gap-3">
            <div className="mr-auto">
              <p className="text-xs text-ink-faint">{count} รายการ</p>
              <p className="num display text-2xl leading-none">฿{baht(total)}</p>
            </div>
            <button className="btn btn-lg" onClick={onClose} disabled={pending}>ปิด</button>
            <button className="btn btn-ink btn-lg" onClick={send} disabled={pending || count === 0}>
              {pending ? "กำลังส่ง…" : "ส่งเข้าครัว"}
            </button>
          </div>
        </div>
      }
    >
      <div className="sticky -top-4 z-10 -mx-4 -mt-4 mb-3 space-y-2 border-b border-line bg-paper px-4 py-3">
        <input type="search" className="field" placeholder="ค้นหาเมนู" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหาเมนู" />
        <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="tablist" aria-label="หมวดหมู่">
          {[{ id: "all", name: "ทั้งหมด" }, ...menu.categories].map((c) => (
            <button key={c.id} role="tab" aria-selected={cat === c.id} onClick={() => setCat(c.id)} className={`btn btn-sm shrink-0 ${cat === c.id ? "btn-ink" : ""}`}>
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {items.length === 0 && <p className="py-10 text-center text-ink-faint">ไม่พบเมนูที่ค้นหา</p>}
      <ul className="divide-y divide-line">
        {items.map((it) => {
          const line = cart[it.id];
          const qty = line?.qty ?? 0;
          const out = it.trackStock && it.stock <= 0;
          return (
            <li key={it.id} className="py-2.5">
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className={out ? "text-ink-faint line-through" : ""}>{it.name}</p>
                  <p className="num text-sm text-ink-faint">
                    ฿{baht(it.price)}
                    {it.trackStock && <span className={isLow(it.stock) ? " font-bold text-chili-deep" : ""}> · {out ? "หมด" : `เหลือ ${it.stock}`}</span>}
                  </p>
                </div>
                {qty > 0 ? (
                  <Stepper value={qty} onChange={(n) => setQty(it.id, n)} max={it.trackStock ? it.stock : 99} label={it.name} />
                ) : (
                  <button className="btn" disabled={out} onClick={() => setQty(it.id, 1)} aria-label={`เพิ่ม ${it.name}`}>
                    <IconPlus width={18} height={18} /> เพิ่ม
                  </button>
                )}
              </div>
              {qty > 0 && (
                <input
                  className="field mt-2 !min-h-10 text-[.95rem]"
                  placeholder="หมายเหตุ เช่น ไม่เผ็ด, ไข่ดาวสุก"
                  maxLength={120}
                  value={line?.note ?? ""}
                  onChange={(e) => setCart((c) => ({ ...c, [it.id]: { qty, note: e.target.value } }))}
                  aria-label={`หมายเหตุ ${it.name}`}
                />
              )}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
