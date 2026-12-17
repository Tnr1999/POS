"use client";

import { useMemo, useState } from "react";
import { StatusMark } from "@/components/icons";
import { Badge } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { ageMinutes, ageText } from "@/lib/time";
import { useNow } from "@/lib/useNow";
import type { BoardItem, BoardOrder } from "@/server/live";
import { stepItemAction } from "./actions";

/** A finished dish nobody has carried out for this long turns red. */
export const SERVE_LATE_MIN = 5;

/**
 * The waiter's list: dishes the kitchen has finished, grouped by table, oldest
 * first. One tap on a dish marks it served - the only place that happens. The
 * "whole table" button only appears when several dishes of one table are ready.
 */
export function ServeQueue({ orders, refresh }: { orders: BoardOrder[]; refresh: () => Promise<void> }) {
  const now = useNow();
  const toast = useToast();
  const [busy, setBusy] = useState<Set<string>>(new Set());

  const groups = useMemo(() => {
    const out = orders
      .map((o) => ({ order: o, items: o.items.filter((i) => i.status === "READY").sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)) }))
      .filter((g) => g.items.length > 0);
    out.sort((a, b) => a.items[0].updatedAt.localeCompare(b.items[0].updatedAt));
    return out;
  }, [orders]);
  const total = groups.reduce((n, g) => n + g.items.length, 0);

  async function serve(items: BoardItem[]) {
    const ids = items.map((i) => i.id);
    setBusy((s) => new Set([...s, ...ids]));
    try {
      for (const it of items) {
        const r = await stepItemAction(it.id, it.status, "forward");
        if (!r.ok) { toast(r.error, "error"); break; }
      }
    } finally {
      await refresh(); // whatever happened, show the truth
      setBusy((s) => { const n = new Set(s); ids.forEach((id) => n.delete(id)); return n; });
    }
  }

  if (total === 0) return null;
  return (
    <section aria-label="รอเสิร์ฟ" className="mb-5">
      <h2 className="mb-2 flex items-center gap-2 text-lg">รอเสิร์ฟ <Badge tone="danger" className="num">{total} จาน</Badge></h2>
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,20rem),1fr))]">
        {groups.map(({ order, items }) => {
          const title = order.tableName ?? `กลับบ้าน #${order.no}`;
          const oldest = ageMinutes(items[0].updatedAt, now);
          const late = oldest >= SERVE_LATE_MIN;
          return (
            <article key={order.id} className={`card overflow-hidden ${late ? "!border-chili" : ""}`} aria-label={`รอเสิร์ฟ ${title}`}>
              <header className="flex items-center justify-between gap-2 px-3 pt-3">
                <h3 className="display truncate text-xl leading-none">{title}</h3>
                <span className="flex shrink-0 items-center gap-1.5">
                  {late && <Badge tone="danger">ค้างแล้ว</Badge>}
                  <span className="num text-sm text-ink-soft">{oldest < 1 ? "เพิ่งเสร็จ" : ageText(oldest)}</span>
                </span>
              </header>
              <ul className="mt-1 divide-y divide-line px-1">
                {items.map((it) => {
                  const m = ageMinutes(it.updatedAt, now);
                  return (
                    <li key={it.id}>
                      <button
                        type="button"
                        onClick={() => serve([it])}
                        disabled={busy.has(it.id)}
                        className="flex min-h-16 w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-paper-deep active:bg-paper-deep disabled:opacity-60"
                        aria-label={`${it.qty} ${it.name} แตะเมื่อเสิร์ฟแล้ว`}
                      >
                        <StatusMark status="READY" size={26} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-lg font-semibold leading-snug [overflow-wrap:anywhere]"><span className="num display">{it.qty}×</span> {it.name}</span>
                          {it.note && <span className="block text-sm font-bold text-chili-deep">{it.note}</span>}
                          <span className={`block text-xs ${m >= SERVE_LATE_MIN ? "font-bold text-chili-deep" : "text-ink-faint"}`}>{m < 1 ? "เพิ่งเสร็จ" : `เสร็จมา ${ageText(m)}`}</span>
                        </span>
                        <span className="btn btn-brand pointer-events-none shrink-0 !min-h-12 px-4">เสิร์ฟแล้ว</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {items.length > 1 && (
                <div className="border-t border-line p-2">
                  <button type="button" className="btn w-full !min-h-12" onClick={() => serve(items)} disabled={items.some((i) => busy.has(i.id))}>
                    เสิร์ฟทั้งโต๊ะ ({items.length} จาน)
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
