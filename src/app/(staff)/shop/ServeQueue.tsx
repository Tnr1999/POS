"use client";

import { useMemo, useState } from "react";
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
  // One flat list, longest-waiting dish first; every dish has its own one-tap "เสิร์ฟ" button.
  const rows = groups.flatMap(({ order, items }) => items.map((it) => ({ order, it }))).sort((a, b) => a.it.updatedAt.localeCompare(b.it.updatedAt));
  return (
    <section aria-label="รอเสิร์ฟ" className="rounded-2xl bg-slip p-3 shadow-[0_1px_2px_rgb(47_39_32/.06),0_0_0_1px_rgb(47_39_32/.05)] sm:p-4">
      <h2 className="mb-2 flex items-center gap-2 text-lg">รอเสิร์ฟ <Badge tone="danger" className="num">{total} จาน</Badge></h2>
      <ul className="divide-y divide-line">
        {rows.map(({ order, it }) => {
          const title = order.tableName ?? `กลับบ้าน #${order.no}`;
          const m = ageMinutes(it.updatedAt, now);
          const late = m >= SERVE_LATE_MIN;
          return (
            <li key={it.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
              <b className={`min-w-[6.75rem] shrink-0 whitespace-nowrap ${late ? "text-chili" : ""}`}>{title}</b>
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium leading-[1.5] [overflow-wrap:anywhere]"><span className="num">{it.qty}×</span> {it.name}</span>
                {it.note && <span className="block text-[0.8125rem] leading-[1.5] text-ink-soft">{it.note}</span>}
              </span>
              <span className={`num shrink-0 text-sm ${late ? "font-semibold text-chili" : "text-ink-soft"}`}>{m < 1 ? "เพิ่งเสร็จ" : ageText(m)}</span>
              <button
                type="button"
                onClick={() => serve([it])}
                disabled={busy.has(it.id)}
                className="btn btn-brand shrink-0 !min-h-12 px-5"
                aria-label={`เสิร์ฟ ${it.qty} ${it.name} ที่ ${title}`}
              >
                เสิร์ฟ
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
