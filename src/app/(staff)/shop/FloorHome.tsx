"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { OnlineBanner } from "@/components/OnlineBanner";
import { baht } from "@/lib/money";
import { ageMinutes, ageText } from "@/lib/time";
import { useNow } from "@/lib/useNow";
import { useLive } from "@/lib/useLive";
import type { BoardData } from "@/server/live";
import { ServeQueue } from "./ServeQueue";
import { TableList } from "./TableList";

type Initial = BoardData & { v: string };

/**
 * The shop opens here: the floor plan. Tap a table (free or with a bill) to sell to it, tap
 * "กลับบ้าน" for a takeaway bill. The strip of finished dishes sits on top - the one place a dish is marked served.
 */
export function FloorHome({ initial }: { initial: Initial }) {
  const { data, stale, refresh } = useLive<Initial>("/api/live/pos", initial);
  const router = useRouter();
  const now = useNow();
  const busy = new Set(data.orders.map((o) => o.tableId).filter(Boolean));
  const free = data.tables.filter((t) => !busy.has(t.id)).length;
  const takeaway = data.orders.filter((o) => !o.tableId);

  return (
    <>
      <OnlineBanner stale={stale} />
      <main className="mx-auto w-full max-w-[96rem] px-4 pb-[calc(var(--nav-h)+1.5rem)] pt-4 lg:px-6 lg:pb-8">
        <header className="mb-4 flex flex-wrap items-center gap-3">
          <div className="mr-auto min-w-0">
            <h1 className="text-2xl font-semibold lg:text-3xl">โต๊ะ</h1>
            {data.tables.length > 0 && <p className="num text-sm text-ink-soft">ว่าง {free} จาก {data.tables.length}</p>}
          </div>
          <Link href="/shop?takeaway=1" className="btn btn-brand">กลับบ้าน</Link>
        </header>

        <div className="space-y-5">
          <ServeQueue orders={data.orders} refresh={refresh} />

          {data.tables.length === 0 ? (
            <p className="card border-dashed px-4 py-10 text-center text-ink-faint">ยังไม่มีโต๊ะ เจ้าของร้านเพิ่มได้ที่ จัดการ → โต๊ะและ QR</p>
          ) : (
            <TableList tables={data.tables} orders={data.orders} onPick={(t, o) => router.push(o ? `/shop?order=${o.id}` : `/shop?table=${t.id}`)} />
          )}

          {takeaway.length > 0 && (
            <section aria-label="กลับบ้าน">
              <h2 className="mb-2 text-lg">กลับบ้าน <span className="num text-ink-faint">{takeaway.length}</span></h2>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
                {takeaway.map((o) => {
                  const total = o.items.reduce((s, i) => s + i.price * i.qty, 0);
                  return (
                    <li key={o.id}>
                      <Link href={`/shop?order=${o.id}`} className="table-card table-bill">
                        <b className="text-[1.0625rem] leading-[1.45]">กลับบ้าน #{o.no}</b>
                        <span className="num display text-xl leading-[1.45]">฿{baht(total)}</span>
                        <span className="num text-[0.8125rem] leading-[1.5] opacity-80">สั่งมา {ageText(ageMinutes(o.createdAt, now))}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      </main>
    </>
  );
}
