"use client";

import { useMemo, useRef, useState } from "react";
import { IconBag, IconPlus } from "@/components/icons";
import { OnlineBanner } from "@/components/OnlineBanner";
import type { Menu } from "@/server/catalog";
import type { BoardData, BoardOrder } from "@/server/live";
import { useLive } from "@/lib/useLive";
import { CheckoutSheet, type ShopPay } from "./CheckoutSheet";
import { OrderEditor, type EditorTarget } from "./OrderEditor";
import { Ticket } from "./Ticket";

type Filter = "all" | "cook" | "ready";
type Initial = BoardData & { v: string };

export function PosBoard({ initial, menu, shop }: { initial: Initial; menu: Menu; shop: ShopPay }) {
  const { data, stale, refresh } = useLive<Initial>("/api/live/pos", initial);
  const [filter, setFilter] = useState<Filter>("all");
  // `n` makes every open a fresh mount, so the editor/checkout always start clean.
  const [editor, setEditor] = useState<(EditorTarget & { n: number }) | null>(null);
  const seq = useRef(0);
  const openEditor = (t: EditorTarget) => setEditor({ ...t, n: ++seq.current });
  // A snapshot, not a live view: the amount on screen must not change under the cashier's finger.
  const [pay, setPay] = useState<BoardOrder | null>(null);

  const needsCooking = (o: Initial["orders"][number]) => o.items.some((i) => i.status !== "SERVED");
  const counts = useMemo(
    () => ({ all: data.orders.length, cook: data.orders.filter(needsCooking).length, ready: data.orders.filter((o) => !needsCooking(o)).length }),
    [data.orders],
  );
  const shown = data.orders.filter((o) => (filter === "all" ? true : filter === "cook" ? needsCooking(o) : !needsCooking(o)));

  const busyTables = new Set(data.orders.map((o) => o.tableId).filter(Boolean));
  const freeTables = data.tables.filter((t) => !busyTables.has(t.id));

  const chips: [Filter, string][] = [["all", "ทั้งหมด"], ["cook", "ต้องทำ"], ["ready", "รอเก็บเงิน"]];

  return (
    <>
      <OnlineBanner stale={stale} />
      <header className="flex flex-wrap items-center gap-3 px-4 pt-4 md:px-6 md:pt-6">
        <h1 className="mr-auto text-2xl sm:mr-0 md:text-3xl">หน้าขาย</h1>
        <div className="order-last flex w-full gap-1.5 overflow-x-auto sm:order-none sm:w-auto sm:flex-1" role="tablist" aria-label="กรองบิล">
          {chips.map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={filter === k}
              onClick={() => setFilter(k)}
              className={`btn btn-sm shrink-0 ${filter === k ? "btn-ink" : ""}`}
            >
              {label} <span className="num opacity-70">{counts[k]}</span>
            </button>
          ))}
        </div>
        <button className="btn btn-brand" onClick={() => openEditor({ kind: "takeaway" })}>
          <IconBag width={20} height={20} /> สั่งกลับบ้าน
        </button>
      </header>

      <main className="px-4 py-6 md:px-6">
        {shown.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-bd px-6 py-14 text-center">
            <p className="display text-xl">{data.orders.length === 0 ? "ยังไม่มีบิลที่เปิดอยู่" : "ไม่มีบิลในหมวดนี้"}</p>
            <p className="mt-1 text-ink-faint">
              {data.orders.length === 0 ? "เลือกโต๊ะว่างด้านล่าง หรือรอลูกค้าสแกน QR สั่งอาหาร" : "ลองเลือกหมวดอื่น"}
            </p>
          </div>
        ) : (
          <div className="grid items-start gap-x-4 gap-y-8 pt-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,19rem),1fr))]">
            {shown.map((o) => (
              <Ticket
                key={o.id}
                order={o}
                onAdd={() => openEditor({ kind: "order", orderId: o.id, label: o.tableName ?? `กลับบ้าน #${o.no}` })}
                onPay={() => setPay(o)}
                refresh={refresh}
              />
            ))}
          </div>
        )}

        {freeTables.length > 0 && (
          <section className="mt-10" aria-labelledby="free-tables">
            <h2 id="free-tables" className="text-lg text-ink-soft">โต๊ะว่าง <span className="num text-ink-faint">{freeTables.length}</span></h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {freeTables.map((t) => (
                <li key={t.id}>
                  <button className="btn" onClick={() => openEditor({ kind: "table", tableId: t.id, label: t.name })}>
                    {t.name} <IconPlus width={16} height={16} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      {editor && <OrderEditor key={editor.n} target={editor} menu={menu} onClose={() => setEditor(null)} onDone={refresh} />}
      {pay && (
        <CheckoutSheet
          key={pay.id}
          order={pay}
          latest={data.orders.find((o) => o.id === pay.id) ?? null}
          shop={shop}
          onClose={() => setPay(null)}
          onPaid={refresh}
        />
      )}
    </>
  );
}
