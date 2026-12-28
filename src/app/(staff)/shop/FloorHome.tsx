"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { OnlineBanner } from "@/components/OnlineBanner";
import { SlipPendingBar } from "@/components/SlipPendingBar";
import { baht } from "@/lib/money";
import { ageMinutes, ageText } from "@/lib/time";
import { useNow } from "@/lib/useNow";
import { useLive } from "@/lib/useLive";
import type { BoardData } from "@/server/live";
import { useEffect, useRef, useState } from "react";
import { useToast } from "@/components/Toast";
import { SERVE_LATE_MIN, ServeQueue } from "./ServeQueue";
import { PushToggle } from "./kitchen/PushToggle";
import { sayServed, wake } from "./kitchen/KitchenBoard";
import { SOUND_KEY, readSound } from "@/lib/kitchenSound";
import { TableList } from "./TableList";
import { TableQrSheet } from "./TableQrSheet";
import { PrinterChip } from "./CounterPrinter";
import { setPrinter } from "./printerStore";
import { waiting as slipsWaiting } from "@/lib/print/shop/counterLogic";

type Initial = BoardData & { v: string };

/**
 * The shop opens here: the floor plan. Tap a table (free or with a bill) to sell to it, tap
 * "กลับบ้าน" for a takeaway bill. The strip of finished dishes sits on top - the one place a dish is marked served.
 */
export function FloorHome({ initial, pushKey = null }: { initial: Initial; pushKey?: string | null }) {
  const { data, stale, refresh } = useLive<Initial>("/api/live/pos", initial);
  const router = useRouter();
  const now = useNow();
  const toast = useToast();
  // "อาหารเสร็จแล้ว" out loud when a new dish becomes ready while this page is open (the sound setting is shared with the kitchen page).
  const [sound, setSound] = useState(false);
  useEffect(() => { void Promise.resolve().then(() => { try { setSound(readSound(localStorage.getItem(SOUND_KEY))); } catch { /* ignore */ } }); }, []);
  useEffect(() => {
    const wakeOnce = () => { if (sound) wake(); };
    window.addEventListener("pointerup", wakeOnce, { once: true }); window.addEventListener("keydown", wakeOnce, { once: true });
    return () => { window.removeEventListener("pointerup", wakeOnce); window.removeEventListener("keydown", wakeOnce); };
  }, [sound]);
  const seenReady = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ids = new Set(data.orders.flatMap((o) => o.items.filter((i) => i.status === "READY").map((i) => i.id)));
    const seen = seenReady.current;
    seenReady.current = ids;
    if (seen && sound && [...ids].some((id) => !seen.has(id))) sayServed();
  }, [data.orders, sound]);
  const [opening, setOpening] = useState<string | null>(null); // the table whose sheet is open (open it / its QR)
  const busy = new Set(data.orders.map((o) => o.tableId).filter(Boolean));
  const free = data.tables.filter((t) => !busy.has(t.id) && !t.session).length;
  const openedEmpty = data.tables.filter((t) => !busy.has(t.id) && t.session).length;
  // slips asked for and not printed yet: the printer in the shop layout reads this (and asks the queue only while one waits)
  const w = slipsWaiting(data.tables, now);
  useEffect(() => { setPrinter({ pending: w.pending, stuck: w.stuck, oldest: w.oldest, floor: true }); }, [w.pending, w.stuck, w.oldest]);
  useEffect(() => () => setPrinter({ floor: false }), []);
  const opTable = data.tables.find((t) => t.id === opening) ?? null;
  const takeaway = data.orders.filter((o) => !o.tableId);
  const readyOf = (o: (typeof data.orders)[number]) => o.items.filter((i) => i.status === "READY");
  const ready = data.orders.filter((o) => o.tableId && readyOf(o).length > 0).length;
  const late = data.orders.filter((o) => o.tableId && readyOf(o).some((i) => ageMinutes(i.updatedAt, now) >= SERVE_LATE_MIN)).length;

  return (
    <>
      <OnlineBanner stale={stale} />
      <SlipPendingBar side="SHOP" />
      <main className="mx-auto w-full max-w-[96rem] px-4 pb-[calc(var(--nav-h)+1.5rem)] pt-4 lg:px-6 lg:pb-8">
        <h1 className="sr-only">ผังโต๊ะ</h1>

        <div className="space-y-4">
          {data.tables.length > 0 && (
            <div className="flex flex-wrap items-start justify-between gap-2">
            <ul className="num flex min-w-0 basis-full flex-wrap gap-1.5 sm:basis-auto text-xs font-semibold sm:gap-2" aria-label="สรุปโต๊ะ">
              <li className="rounded-lg bg-paper-deep px-2 py-1 sm:px-2.5 text-ink-soft">ว่าง {free}</li>
              {openedEmpty > 0 && <li className="rounded-lg bg-herb-wash px-2 py-1 sm:px-2.5 text-ok">เปิดแล้ว {openedEmpty}</li>}
              <li className="rounded-lg bg-accent-wash px-2 py-1 sm:px-2.5 text-brand">มีบิล {busy.size}</li>
              {ready > 0 && <li className="rounded-lg bg-herb-wash px-2 py-1 sm:px-2.5 text-ok">รอเสิร์ฟ {ready}</li>}
              {late > 0 && <li className="rounded-lg bg-chili-wash px-2 py-1 sm:px-2.5 text-chili-deep">รอนาน {late}</li>}
            </ul>
            <span className="flex max-w-full flex-wrap items-center gap-2">
              <button className={`btn btn-sm !px-3 ${sound ? "btn-brand" : ""}`} aria-pressed={sound} onClick={() => { const on = !sound; setSound(on); try { localStorage.setItem(SOUND_KEY, on ? "1" : "0"); } catch { /* ignore */ } if (on) { wake(); sayServed(); } else window.speechSynthesis?.cancel(); }}>เสียง {sound ? "เปิด" : "ปิด"}</button>
              <PrinterChip />
              <PushToggle small publicKey={pushKey} station="SERVE" toast={toast} />
              <Link href="/shop?takeaway=1" className="btn btn-sm whitespace-nowrap !px-3 lg:!hidden">+ กลับบ้าน</Link>
            </span>
            </div>
          )}
          <ServeQueue orders={data.orders} refresh={refresh} />

          <div className="grid items-start gap-4 wide:grid-cols-[minmax(0,1fr)_24rem]">
            {data.tables.length === 0 ? (
              <p className="card border-dashed px-4 py-10 text-center text-ink-faint">ยังไม่มีโต๊ะ เจ้าของร้านเพิ่มได้ที่ จัดการ → โต๊ะและ QR</p>
            ) : (
              <TableList className="topnav:!grid-cols-4" tables={data.tables} orders={data.orders} onPick={(t, o) => (o ? router.push(`/shop?order=${o.id}`) : t.session ? router.push(`/shop?table=${t.id}`) : setOpening(t.id))} />
            )}

            <section aria-label="กลับบ้าน" className={`card p-4 md:p-5 ${takeaway.length === 0 ? "hidden lg:block" : ""}`}>
              <div className="mb-2 flex items-center gap-3">
                <h2 className="mr-auto text-lg font-bold">กลับบ้าน</h2>
                <Link href="/shop?takeaway=1" className="btn btn-brand !hidden lg:!inline-flex">+ กลับบ้าน</Link>
              </div>
              {takeaway.length === 0 ? <p className="text-ink-soft">ยังไม่มีบิลกลับบ้าน</p> : (
                <ul className="divide-y divide-line">
                  {takeaway.map((o) => {
                    const total = o.items.reduce((s, i) => s + i.price * i.qty, 0);
                    return (
                      <li key={o.id}>
                        <Link href={`/shop?order=${o.id}`} className="flex min-h-14 items-center gap-3 py-2">
                          <b className="num w-10 shrink-0">#{o.no}</b>
                          <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{o.items.map((i) => `${i.name} ×${i.qty}`).join(", ") || "ยังไม่มีรายการ"}</span><span className="num block truncate text-sm text-ink-soft">สั่งมา {ageText(ageMinutes(o.createdAt, now))}</span></span>
                          <span className="num display shrink-0 font-semibold">฿{baht(total)}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      </main>
      {opTable && <TableQrSheet key={opTable.id} table={opTable} session={opTable.session} onChanged={() => void refresh()} onClose={() => setOpening(null)} onOrder={() => router.push(`/shop?table=${opTable.id}`)} />}
    </>
  );
}
