"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { IconBag, IconChevronLeft, IconPlus } from "@/components/icons";
import { OnlineBanner } from "@/components/OnlineBanner";
import { Badge, EmptyState, PageContainer } from "@/components/ui";
import { baht } from "@/lib/money";
import { ageMinutes, ageText } from "@/lib/time";
import { useNow } from "@/lib/useNow";
import type { BoardData, BoardOrder } from "@/server/live";
import { useLive } from "@/lib/useLive";
import { CheckoutSheet, type ShopPay } from "./CheckoutSheet";
import { Ticket } from "./Ticket";

type Filter = "all" | "cook" | "ready";
type Initial = BoardData & { v: string };

export function PosBoard({ initial, shop }: { initial: Initial; shop: ShopPay }) {
  const { data, stale, refresh } = useLive<Initial>("/api/live/pos", initial);
  const [filter, setFilter] = useState<Filter>("all");
  const [sel, setSel] = useState<string | null>(null);
  const now = useNow();
  // A snapshot, not a live view: the amount on screen must not change under the cashier's finger.
  const [pay, setPay] = useState<BoardOrder | null>(null);

  const needsCooking = (o: Initial["orders"][number]) => o.items.some((i) => i.status !== "SERVED");
  const counts = useMemo(
    () => ({ all: data.orders.length, cook: data.orders.filter(needsCooking).length, ready: data.orders.filter((o) => !needsCooking(o)).length }),
    [data.orders],
  );
  const shown = data.orders.filter((o) => (filter === "all" ? true : filter === "cook" ? needsCooking(o) : !needsCooking(o)));

  // Master-detail: on a wide screen the first bill is open by default; on a phone the list comes first.
  const current = shown.find((o) => o.id === sel) ?? (sel ? null : shown[0] ?? null);
  const showDetail = sel !== null && shown.some((o) => o.id === sel);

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
          <div className="grid items-start gap-4 md:grid-cols-[minmax(17rem,22rem)_1fr] min-[1200px]:grid-cols-[23.75rem_1fr]">
            <ul className={`card divide-y divide-line overflow-hidden ${showDetail ? "hidden md:block" : ""}`} aria-label="รายการบิล">
              {shown.map((o) => {
                const waiting = o.items.filter((i) => i.status === "PENDING");
                const mins = waiting[0] ? ageMinutes(waiting[0].createdAt, now) : 0;
                const late = mins >= 15;
                const done = o.items.every((i) => i.status === "SERVED");
                const total = o.items.reduce((sum, i) => sum + i.price * i.qty, 0);
                const on = current?.id === o.id;
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      onClick={() => setSel(o.id)}
                      aria-current={on ? "true" : undefined}
                      className={`flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-paper-deep ${on ? "bg-brand-wash md:shadow-[inset_3px_0_0_var(--color-brand)]" : ""}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="display block truncate text-lg leading-tight">{o.tableName ?? "กลับบ้าน"}</span>
                        <span className="num text-sm text-ink-soft">#{o.no}{waiting.length > 0 ? ` · ${mins < 1 ? "เพิ่งสั่ง" : `รอ ${ageText(mins)}`}` : ""}</span>
                      </span>
                      <span className="flex flex-col items-end gap-1">
                        <span className="num display text-lg">฿{baht(total)}</span>
                        {late ? <Badge tone="danger">ช้าแล้ว</Badge> : done ? <Badge tone="ok">รอเก็บเงิน</Badge> : waiting.length > 0 ? <Badge tone="warn">รอทำ</Badge> : o.items.some((i) => i.status === "PREPARING") ? <Badge tone="info">กำลังทำ</Badge> : <Badge tone="info">รอเสิร์ฟ</Badge>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className={showDetail ? "" : "hidden md:block"}>
              <div className="mb-2 md:hidden">
                <button type="button" className="btn btn-quiet btn-sm" onClick={() => setSel(null)}>
                  <IconChevronLeft width={18} height={18} aria-hidden="true" /> กลับไปรายการบิล
                </button>
              </div>
              {current && (
                <Ticket key={current.id} order={current} href={`/shop?order=${current.id}`} onPay={() => setPay(current)} refresh={refresh} />
              )}
            </div>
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
