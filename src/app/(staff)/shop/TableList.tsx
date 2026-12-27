"use client";

import { baht } from "@/lib/money";
import { ageMinutes, ageText } from "@/lib/time";
import { useNow } from "@/lib/useNow";
import type { BoardData, BoardOrder } from "@/server/live";
import { SERVE_LATE_MIN } from "./ServeQueue";

/**
 * The floor plan: one card per table in four states - free, has a bill (total + how long they have
 * been seated), has dishes ready to carry out, or a ready dish waiting past SERVE_LATE_MIN (solid red).
 */
export function TableList({
  tables, orders, onPick, className = "",
}: {
  tables: BoardData["tables"];
  orders: BoardOrder[];
  onPick: (table: BoardData["tables"][number], order: BoardOrder | null) => void;
  className?: string;
}) {
  const now = useNow();
  return (
    <ul className={`grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] ${className}`}>
      {tables.map((t) => {
        const o = orders.find((x) => x.tableId === t.id) ?? null;
        const readyItems = o ? o.items.filter((i) => i.status === "READY") : [];
        const oldest = readyItems.reduce<number>((m, i) => Math.max(m, ageMinutes(i.updatedAt, now)), 0);
        const late = readyItems.length > 0 && oldest >= SERVE_LATE_MIN;
        const total = o ? o.items.reduce((s, i) => s + i.price * i.qty, 0) : 0;
        const seated = o ? ageText(ageMinutes(o.createdAt, now)) : "";
        const opened = !o && !!t.session; // opened (QR out) but nobody has ordered yet
        const tone = opened ? "table-open" : !o ? "table-free" : late ? "table-late" : readyItems.length > 0 ? "table-ready" : "table-bill";
        return (
          <li key={t.id}>
            <button
              type="button"
              className={`table-card ${tone}`}
              onClick={() => onPick(t, o)}
              aria-label={`${t.name} ${o ? `มีบิล ฿${baht(total)} นั่งมา ${seated}` : opened ? "เปิดแล้ว ยังไม่สั่ง" : "ว่าง แตะเพื่อเปิด"}${readyItems.length > 0 ? ` รอเสิร์ฟ ${readyItems.length} จาน${late ? " เกินเวลา" : ""}` : ""}`}
            >
              <span className="flex w-full items-start justify-between gap-2">
                <b className="text-[1.0625rem] leading-[1.45]">{t.name}</b>
              </span>
              {o ? (
                <>
                  <span className="num display text-xl leading-[1.45]">฿{baht(total)}</span>
                  <span className="flex w-full flex-wrap items-center justify-between gap-x-2">
                    <span className="num text-[0.8125rem] leading-[1.5] opacity-80">นั่งมา {seated}</span>
                    {readyItems.length > 0 && <span className="num table-pill">รอเสิร์ฟ {readyItems.length}</span>}
                  </span>
                </>
              ) : (
                opened ? <small className="text-sm leading-[1.5]">เปิดแล้ว ยังไม่สั่ง</small> : <span className="text-sm leading-[1.5]">ว่าง · แตะเพื่อเปิด</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
