"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { IconBag, IconPlus } from "@/components/icons";
import { OnlineBanner } from "@/components/OnlineBanner";
import { EmptyState, PageContainer } from "@/components/ui";
import type { BoardData, BoardOrder } from "@/server/live";
import { useLive } from "@/lib/useLive";
import { CheckoutSheet, type ShopPay } from "./CheckoutSheet";
import { Ticket } from "./Ticket";

type Filter = "all" | "cook" | "ready";
type Initial = BoardData & { v: string };

export function PosBoard({ initial, shop }: { initial: Initial; shop: ShopPay }) {
  const { data, stale, refresh } = useLive<Initial>("/api/live/pos", initial);
  const [filter, setFilter] = useState<Filter>("all");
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
      <PageContainer width="xl">
        <header className="mb-6 flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h1 className="text-2xl md:text-3xl">บิลและโต๊ะ</h1>
            <p className="hint mt-1">ติดตามอาหารที่ต้องทำ เก็บเงิน หรือเพิ่มรายการให้โต๊ะที่เปิดอยู่</p>
          </div>
          <Link href="/shop" className="btn btn-brand">
            <IconBag width={20} height={20} /> สั่งอาหาร / กลับบ้าน
          </Link>
          <div className="seg w-full overflow-x-auto sm:w-auto" role="tablist" aria-label="กรองบิล">
            {chips.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className="shrink-0 gap-1.5">
                {label} <span className="num opacity-70">{counts[k]}</span>
              </button>
            ))}
          </div>
        </header>

        {shown.length === 0 ? (
          <EmptyState
            icon={<IconBag />}
            title={data.orders.length === 0 ? "ยังไม่มีบิลที่เปิดอยู่" : "ไม่มีบิลในหมวดนี้"}
            hint={data.orders.length === 0 ? "เลือกโต๊ะว่างด้านล่าง หรือรอลูกค้าสแกน QR สั่งอาหาร" : "ลองเลือกหมวดอื่น"}
          />
        ) : (
          <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,19rem),1fr))]">
            {shown.map((o) => (
              <Ticket
                key={o.id}
                order={o}
                href={`/shop?order=${o.id}`}
                onPay={() => setPay(o)}
                refresh={refresh}
              />
            ))}
          </div>
        )}

        {freeTables.length > 0 && (
          <section className="mt-10" aria-labelledby="free-tables">
            <h2 id="free-tables" className="text-lg">โต๊ะว่าง <span className="num text-ink-faint">{freeTables.length}</span></h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {freeTables.map((t) => (
                <li key={t.id}>
                  <Link className="btn" href={`/shop?table=${t.id}`}>
                    {t.name} <IconPlus width={16} height={16} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </PageContainer>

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
