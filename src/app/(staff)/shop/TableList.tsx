"use client";

import { baht } from "@/lib/money";
import type { BoardData, BoardOrder } from "@/server/live";

/**
 * The one list of tables used by both the sell screen ("send the order to…")
 * and the bills page (the floor plan): a card per table that says whether it is
 * free, has an open bill, or has dishes waiting to be carried out.
 */
export function TableList({
  tables, orders, selectedTableId, onPick, lead, className = "",
}: {
  tables: BoardData["tables"];
  orders: BoardOrder[];
  selectedTableId?: string | null;
  onPick: (table: BoardData["tables"][number], order: BoardOrder | null) => void;
  /** extra cards in front (the sell screen's "takeaway" entries) */
  lead?: React.ReactNode;
  className?: string;
}) {
  return (
    <ul className={`grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 ${className}`}>
      {lead}
      {tables.map((t) => {
        const o = orders.find((x) => x.tableId === t.id) ?? null;
        const ready = o ? o.items.filter((i) => i.status === "READY").length : 0;
        const on = selectedTableId === t.id;
        return (
          <li key={t.id}>
            <button
              type="button"
              className={`card relative flex min-h-[4.75rem] w-full flex-col items-start gap-1 p-4 text-left ${on ? "!border-brand" : ""} ${ready > 0 ? "!border-chili" : ""}`}
              onClick={() => onPick(t, o)}
              aria-label={`${t.name} ${o ? `มีบิล ฿${baht(o.items.reduce((s, i) => s + i.price * i.qty, 0))}` : "ว่าง"}${ready > 0 ? ` รอเสิร์ฟ ${ready} จาน` : ""}`}
            >
              <span className="display text-lg font-semibold">{t.name}</span>
              {o ? <span className="num text-sm text-chili-deep">มีบิล ฿{baht(o.items.reduce((s, i) => s + i.price * i.qty, 0))}</span> : <span className="text-sm text-ink-faint">ว่าง</span>}
              {ready > 0 && <span className="num absolute right-2 top-2 rounded-full bg-[#d32f2f] px-2 py-0.5 text-xs font-bold text-white">รอเสิร์ฟ {ready}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
