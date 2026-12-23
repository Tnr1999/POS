"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Sheet } from "@/components/Sheet";
import { useToast } from "@/components/Toast";
import { baht } from "@/lib/money";
import { reorderMenuAction } from "../actions";

export type ReorderItem = { id: string; name: string; price: number; active: boolean };
/** One menu to put in order: the shop's (boothId "") or one booth's. `items` arrive in today's order. */
export type ReorderGroup = { boothId: string; title: string | null; items: ReorderItem[] };

const Arrow = ({ up }: { up: boolean }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={up ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} /></svg>
);
const Top = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 4h12M6 20l6-8 6 8" /></svg>
);

/** "จัดลำดับ": move dishes up and down (or straight to the top) and save once. The order is what the sell page shows. */
export function ReorderSheet({ open, onClose, groups }: { open: boolean; onClose: () => void; groups: ReorderGroup[] }) {
  const [order, setOrder] = useState<Record<string, string[]>>({});
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const idsOf = (g: ReorderGroup) => order[g.boothId] ?? g.items.map((i) => i.id);
  const move = (g: ReorderGroup, id: string, to: "up" | "down" | "top") => {
    const ids = [...idsOf(g)];
    const at = ids.indexOf(id);
    const dest = to === "top" ? 0 : to === "up" ? at - 1 : at + 1;
    if (at < 0 || dest < 0 || dest >= ids.length) return;
    ids.splice(at, 1);
    ids.splice(dest, 0, id);
    setOrder((o) => ({ ...o, [g.boothId]: ids }));
  };
  const changed = groups.filter((g) => idsOf(g).join() !== g.items.map((i) => i.id).join());
  const save = () => start(async () => {
    for (const g of changed) {
      const r = await reorderMenuAction(g.boothId, idsOf(g));
      if (!r.ok) { toast(r.error ?? "บันทึกไม่สำเร็จ"); return; }
    }
    toast("บันทึกลำดับแล้ว");
    setOrder({});
    router.refresh();
    onClose();
  });
  const close = () => { setOrder({}); onClose(); };

  return (
    <Sheet
      open={open} onClose={close} title="จัดลำดับเมนู"
      footer={<div className="flex gap-2"><button type="button" className="btn" onClick={close}>ยกเลิก</button><button type="button" className="btn btn-brand flex-1" onClick={save} disabled={pending || changed.length === 0} aria-busy={pending}>{pending ? "กำลังบันทึก…" : "บันทึกลำดับ"}</button></div>}
    >
      <p className="mb-3 text-sm text-ink-soft">เมนูบนสุดจะอยู่หน้าสุดในหน้าขาย กดลูกศรเพื่อเลื่อนขึ้น/ลง หรือกดเครื่องหมายบนสุดเพื่อยกขึ้นไปไว้หน้าสุด</p>
      <div className="space-y-5">
        {groups.map((g) => {
          const byId = new Map(g.items.map((i) => [i.id, i]));
          const ids = idsOf(g);
          return (
            <section key={g.boothId} aria-label={g.title ?? "เมนู"}>
              {g.title && <h3 className="label">{g.title}</h3>}
              <ol className="card divide-y divide-line overflow-hidden">
                {ids.map((id, n) => {
                  const it = byId.get(id)!;
                  return (
                    <li key={id} className="flex items-center gap-1 py-1 pl-3 pr-1">
                      <span className="num w-6 shrink-0 text-sm text-ink-faint">{n + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate text-[0.9375rem] font-medium ${it.active ? "" : "text-ink-soft"}`}>{it.name}</span>
                        <span className="num block text-sm text-ink-soft">฿{baht(it.price)}{it.active ? "" : " · ปิดขาย"}</span>
                      </span>
                      <button type="button" className="btn btn-quiet !min-h-11 !min-w-11 !px-0" aria-label={`ยก ${it.name} ขึ้นบนสุด`} onClick={() => move(g, id, "top")} disabled={n === 0}><Top /></button>
                      <button type="button" className="btn btn-quiet !min-h-11 !min-w-11 !px-0" aria-label={`เลื่อน ${it.name} ขึ้น`} onClick={() => move(g, id, "up")} disabled={n === 0}><Arrow up /></button>
                      <button type="button" className="btn btn-quiet !min-h-11 !min-w-11 !px-0" aria-label={`เลื่อน ${it.name} ลง`} onClick={() => move(g, id, "down")} disabled={n === ids.length - 1}><Arrow up={false} /></button>
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>
    </Sheet>
  );
}
