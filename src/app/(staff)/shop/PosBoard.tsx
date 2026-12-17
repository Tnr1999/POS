"use client";

import { PageHeader } from "@/components/PageHeader";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { IconBag, IconChevronLeft } from "@/components/icons";
import { OnlineBanner } from "@/components/OnlineBanner";
import { Badge, EmptyState, PageContainer } from "@/components/ui";
import { baht } from "@/lib/money";
import { ageMinutes, ageText } from "@/lib/time";
import { useNow } from "@/lib/useNow";
import type { BoardData, BoardOrder } from "@/server/live";
import { useLive } from "@/lib/useLive";
import { CheckoutSheet, type ShopPay } from "./CheckoutSheet";
import { ServeQueue } from "./ServeQueue";
import { TableList } from "./TableList";
import { Ticket } from "./Ticket";

type Filter = "all" | "cook" | "ready";
type Initial = BoardData & { v: string };

export function PosBoard({ initial, shop }: { initial: Initial; shop: ShopPay }) {
  const { data, stale, refresh } = useLive<Initial>("/api/live/pos", initial);
  const [filter, setFilter] = useState<Filter>("all");
  const [sel, setSel] = useState<string | null>(null);
  const now = useNow();
  const router = useRouter();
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

  const unpaid = data.orders.reduce((s, o) => s + o.items.reduce((t, i) => t + i.price * i.qty, 0), 0);
  const chips: [Filter, string][] = [["all", "ทั้งหมด"], ["cook", "ต้องทำ"], ["ready", "รอเก็บเงิน"]];

  return (
    <>
      <OnlineBanner stale={stale} />
      <PageContainer width="tool">
        <PageHeader
          title="บิลและโต๊ะ"
          actions={<><span className="text-sm text-ink-soft max-sm:hidden">ยังไม่เก็บเงิน <b className="num text-base text-ink">฿{baht(unpaid)}</b></span><Link href="/shop" className="btn"><IconBag width={20} height={20} /> สั่งอาหาร</Link></>}
        />
        <ServeQueue orders={data.orders} refresh={refresh} />
        <div className="hscroll -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 py-1 md:-mx-8 md:px-8" role="tablist" aria-label="กรองบิล">
          {chips.map(([k, label]) => {
            const on = filter === k;
            return (
              <button key={k} role="tab" aria-selected={on} onClick={() => setFilter(k)}
                className={`inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors ${on ? "bg-ink text-paper" : "bg-slip text-ink-soft ring-1 ring-line hover:text-ink"}`}>
                {label} <span className={`num text-[0.8125rem] font-normal ${on ? "text-paper/70" : "text-ink-faint"}`}>{counts[k]}</span>
              </button>
            );
          })}
        </div>

        {shown.length === 0 ? (
          <EmptyState
            title={data.orders.length === 0 ? "ยังไม่มีบิลที่เปิดอยู่" : "ไม่มีบิลในหมวดนี้"}
            hint={data.orders.length === 0 ? "เลือกโต๊ะว่างด้านล่าง หรือรอลูกค้าสแกน QR สั่งอาหาร" : "ลองเลือกหมวดอื่น"}
          />
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(min(17rem,40vw),min(26.25rem,45vw))_minmax(0,1fr)] 2xl:grid-cols-[clamp(420px,26vw,520px)_minmax(0,1fr)]">
            <ul className={`card divide-y divide-line overflow-hidden ${showDetail ? "hidden lg:block" : ""}`} aria-label="รายการบิล">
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
                      className={`flex min-h-16 w-full items-center gap-3 border-l-4 py-3 pl-3 pr-4 text-left transition-colors hover:bg-paper-deep ${late ? "border-chili" : done ? "border-herb" : waiting.length > 0 ? "border-mustard" : "border-info"} ${on ? "bg-paper-deep" : ""}`}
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
            <div className={`min-w-0 2xl:max-w-[53.75rem] ${showDetail ? "" : "hidden lg:block"}`}>
              <div className="mb-2 lg:hidden">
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

        {data.tables.length > 0 && (
          <section className="mt-10" aria-labelledby="floor">
            <h2 id="floor" className="text-lg">ผังโต๊ะ <span className="num text-ink-faint">{data.tables.length - freeTables.length}/{data.tables.length} มีบิล</span></h2>
            <p className="mt-1 text-sm text-ink-faint">แตะโต๊ะที่มีบิลเพื่อดูบิล แตะโต๊ะว่างเพื่อสั่งอาหารให้โต๊ะนั้น</p>
            <TableList
              className="mt-3"
              tables={data.tables}
              orders={data.orders}
              selectedTableId={current?.tableId ?? null}
              onPick={(t, o) => {
                if (!o) { router.push(`/shop?table=${t.id}`); return; }
                setFilter("all");
                setSel(o.id);
                requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "smooth" }));
              }}
            />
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
