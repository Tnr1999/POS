"use client";

import { useMemo, useRef, useState } from "react";
import { IconBag, IconCheck, IconPlus, StatusMark, STATUS_TEXT } from "@/components/icons";
import { OnlineBanner } from "@/components/OnlineBanner";
import { Sheet } from "@/components/Sheet";
import { Stepper } from "@/components/Stepper";
import { Badge, EmptyState } from "@/components/ui";
import { ItemIcon } from "@/components/FoodIcon";
import { baht } from "@/lib/money";
import { useLive } from "@/lib/useLive";
import type { Menu } from "@/server/catalog";
import type { CustomerData } from "@/server/live";

type Cart = Record<string, { qty: number; note: string }>;
type Live = CustomerData & { v?: string };

export function CustomerApp({ token, shopName, menu, initial, extras }: { token: string; shopName: string; menu: Menu; initial: CustomerData; extras: boolean }) {
  const { data, stale, refresh } = useLive<Live>(`/api/live/t/${token}`, initial, 5000);
  const [tab, setTab] = useState<"menu" | "order">("menu");
  const [cart, setCart] = useState<Cart>({});
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentNote, setSentNote] = useState(false);
  const submissionId = useRef(typeof crypto !== "undefined" ? crypto.randomUUID() : "");
  const byId = useMemo(() => new Map(menu.items.map((i) => [i.id, i])), [menu.items]);

  const stockOf = (id: string) => {
    const it = byId.get(id);
    if (!it?.trackStock) return Infinity;
    return data.stock[id] ?? it.stock;
  };

  // What is really orderable: if someone else took the last portions, the cart shrinks to match.
  const qtyOf = (id: string) => Math.max(0, Math.min(cart[id]?.qty ?? 0, stockOf(id), 20));

  const lines = Object.entries(cart)
    .map(([id, l]) => [id, { ...l, qty: qtyOf(id) }] as const)
    .filter(([id, l]) => l.qty > 0 && byId.has(id));
  const count = lines.reduce((s, [, l]) => s + l.qty, 0);
  const total = lines.reduce((s, [id, l]) => s + byId.get(id)!.price * l.qty, 0);
  const billItems = data.order?.items ?? [];
  const billTotal = billItems.reduce((s, i) => s + i.price * i.qty, 0);
  const unfinished = billItems.filter((i) => i.status !== "SERVED").length;

  const sections = useMemo(() => {
    const groups = menu.categories
      .map((c) => ({ id: c.id, name: c.name, items: menu.items.filter((i) => i.categoryId === c.id) }))
      .filter((g) => g.items.length > 0);
    const rest = menu.items.filter((i) => !i.categoryId);
    return rest.length ? [...groups, { id: "other", name: "อื่น ๆ", items: rest }] : groups;
  }, [menu]);

  function setQty(id: string, qty: number) {
    setCart((c) => ({ ...c, [id]: { note: c[id]?.note ?? "", qty: Math.max(0, Math.min(qty, stockOf(id), 20)) } }));
  }

  async function send() {
    if (sending || lines.length === 0) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/t/${token}/order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submissionId: submissionId.current,
          lines: lines.map(([menuItemId, l]) => ({ menuItemId, qty: l.qty, note: l.note.trim() || null })),
        }),
        signal: AbortSignal.timeout(15000),
      });
      const body = (await res.json().catch(() => null)) as { ok: boolean; error?: string } | null;
      if (!res.ok || !body?.ok) {
        setError(body?.error ?? "ส่งไม่สำเร็จ ลองอีกครั้ง");
        void refresh();
        return;
      }
      setCart({});
      submissionId.current = crypto.randomUUID();
      setOpen(false);
      setTab("order");
      setSentNote(true);
      void refresh(); // show the new bill immediately, don't wait for the next poll
    } catch {
      // Same submissionId on the retry, so if the first one actually got through nothing doubles up.
      setError("ส่งไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วกดส่งอีกครั้ง ตะกร้ายังอยู่ครบ");
    } finally {
      setSending(false);
    }
  }

  const TONE = { PENDING: "neutral", PREPARING: "warn", READY: "info", SERVED: "ok", CANCELLED: "danger" } as const;

  return (
    <div className="mx-auto min-h-dvh max-w-3xl pb-28 min-[900px]:max-w-6xl min-[900px]:pb-10">
      <OnlineBanner stale={stale} />
      <header className="flex items-center justify-between gap-3 px-4 pb-4 pt-6 sm:px-6 min-[900px]:px-8">
        <div className="min-w-0">
          <p className="hint">เมนูอาหาร</p>
          <h1 className="display truncate text-3xl leading-tight">{shopName}</h1>
        </div>
        <Badge tone="sun" className="shrink-0 !min-h-10 !px-4 !text-base">{data.table.name}</Badge>
      </header>

      <div className="sticky top-0 z-30 bg-paper/95 px-4 pb-2 pt-1 backdrop-blur-[2px] sm:px-6 min-[900px]:static min-[900px]:bg-transparent min-[900px]:px-8 min-[900px]:pb-0 min-[900px]:backdrop-blur-none">
        <div className="min-[900px]:hidden"><div className="seg flex w-full" role="tablist" aria-label="เมนูหรือออเดอร์">
          {([["menu", "เมนู"], ["order", "ออเดอร์ของโต๊ะ"]] as const).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className="flex-1 justify-center gap-2">
              {label}
              {k === "order" && billItems.length > 0 && <span className="num grid h-6 min-w-6 place-items-center rounded-full bg-brand px-1.5 text-xs font-bold text-onbrand">{billItems.length}</span>}
            </button>
          ))}
        </div></div>
        {sections.length > 1 && tab === "menu" && (
          <div className="min-[900px]:hidden">
            <nav className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6" aria-label="หมวดหมู่">
              {sections.map((c) => (
                <a key={c.id} href={`#cat-${c.id}`} className="chip shrink-0">{c.name}</a>
              ))}
            </nav>
          </div>
        )}
      </div>

      <div className="min-[900px]:grid min-[900px]:grid-cols-[minmax(0,1fr)_25rem] min-[900px]:items-start min-[900px]:gap-8 min-[900px]:px-8">
        <main className={`px-4 sm:max-[899px]:px-6 min-[900px]:px-0 ${tab === "menu" ? "" : "max-[899px]:hidden"}`}>
          {sections.length > 1 && (
            <div className="sticky top-0 z-30 hidden bg-paper py-3 min-[900px]:block">
              <nav className="flex gap-2 overflow-x-auto" aria-label="หมวดหมู่ (จอกว้าง)">
                {sections.map((c) => (
                  <a key={c.id} href={`#cat-${c.id}`} className="chip shrink-0">{c.name}</a>
                ))}
              </nav>
            </div>
          )}
          {sections.length === 0 && <div className="mt-8"><EmptyState icon={<IconBag />} title="ร้านยังไม่ได้ใส่เมนู" hint="กรุณาเรียกพนักงานเพื่อสั่งอาหาร" /></div>}
          {sections.map((c) => (
            <section key={c.id} id={`cat-${c.id}`} className="scroll-mt-28 pt-6" aria-labelledby={`h-${c.id}`}>
              <h2 id={`h-${c.id}`} className="mb-3 flex items-baseline gap-2 text-xl">{c.name} <span className="num text-sm font-normal text-ink-faint">{c.items.length}</span></h2>
              <ul className="grid grid-cols-2 gap-3 sm:max-[899px]:grid-cols-3 min-[900px]:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
                {c.items.map((it) => {
                  const qty = qtyOf(it.id);
                  const left = stockOf(it.id);
                  const out = left <= 0;
                  return (
                    <li key={it.id} className={`card flex flex-col items-center p-3 text-center ${qty > 0 ? "!border-brand" : ""}`}>
                      <span className={`relative grid h-24 w-24 place-items-center overflow-hidden rounded-full bg-sun-wash sm:h-28 sm:w-28 ${out ? "opacity-50 grayscale" : ""}`}>
                        <ItemIcon item={it} categories={menu.categories} width={56} height={56} className="text-brand" />
                        {it.imageUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={it.imageUrl} alt="" width={112} height={112} loading="lazy" decoding="async" referrerPolicy="no-referrer"
                            className="absolute inset-0 h-full w-full bg-sun-wash object-cover"
                            onError={(e) => { e.currentTarget.style.display = "none"; }} />
                        )}
                      </span>
                      <h3 className={`mt-3 line-clamp-2 min-h-[2.6em] font-medium leading-snug ${out ? "text-ink-faint line-through" : ""}`}>{it.name}</h3>
                      {it.description ? <p className="line-clamp-2 text-xs leading-snug text-ink-faint">{it.description}</p> : null}
                      <p className="num display mt-1 text-lg font-bold">฿{baht(it.price)}</p>
                      <p className="mb-2 min-h-5 text-xs font-semibold text-chili-deep">{out ? "หมดแล้ว" : left <= 3 ? `เหลือ ${left} ที่สุดท้าย` : ""}</p>
                      <div className="mt-auto">
                        {qty > 0 ? (
                          <Stepper value={qty} onChange={(n) => setQty(it.id, n)} max={Math.min(left, 20)} label={it.name} />
                        ) : (
                          <button className="btn btn-sm w-full min-w-28" disabled={out} onClick={() => setQty(it.id, 1)} aria-label={`เพิ่ม ${it.name}`}>
                            <IconPlus width={18} height={18} aria-hidden="true" /> เพิ่ม
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </main>
        <aside className={`px-4 pt-4 sm:max-[899px]:px-6 min-[900px]:sticky min-[900px]:top-4 min-[900px]:px-0 min-[900px]:pt-6 ${tab === "order" ? "" : "max-[899px]:hidden"}`} aria-label="ออเดอร์ของโต๊ะ">
          {count > 0 && (
            <div className="mb-4 hidden min-[900px]:block">
              <button className="btn btn-brand btn-lg w-full justify-between" onClick={() => { setError(null); setOpen(true); }}>
                <span className="flex items-center gap-3">
                  <span className="num grid h-8 min-w-8 place-items-center rounded-full bg-onbrand px-2 text-base font-bold text-brand">{count}</span>
                  ดูตะกร้า
                </span>
                <span className="num display text-xl">฿{baht(total)}</span>
              </button>
            </div>
          )}
          {sentNote && (
            <p role="status" className="mb-4 flex items-center gap-2 rounded-2xl bg-herb-wash px-4 py-3 font-semibold text-herb">
              <IconCheck width={20} height={20} aria-hidden="true" /> ส่งออเดอร์ให้ครัวแล้ว กำลังเตรียมให้ครับ
            </p>
          )}
          {billItems.length === 0 ? (
            <EmptyState icon={<IconBag />} title="ยังไม่ได้สั่งอะไร" hint="เลือกเมนูที่อยากทาน แล้วส่งให้ครัวได้เลย" action={<div className="mt-2 min-[900px]:hidden"><button className="btn btn-brand" onClick={() => setTab("menu")}>ไปเลือกเมนู</button></div>} />
          ) : (
            <article className="card">
              <header className="flex items-center justify-between gap-3 px-4 pt-4">
                <h2 className="display text-2xl">{data.table.name}</h2>
                <Badge tone={unfinished > 0 ? "warn" : "ok"}>{unfinished > 0 ? `รออีก ${unfinished} รายการ` : "เสิร์ฟครบแล้ว"}</Badge>
              </header>
              <ul className="mt-2 divide-y divide-line px-4">
                {billItems.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 py-3">
                    <StatusMark status={i.status} size={22} />
                    <span className="min-w-0 flex-1">
                      <span className="num display">{i.qty}×</span> {i.name}
                      <span className="mt-0.5 block"><Badge tone={TONE[i.status]}>{STATUS_TEXT[i.status]}</Badge></span>
                    </span>
                    <span className="num text-ink-soft">{baht(i.price * i.qty)}</span>
                  </li>
                ))}
              </ul>
              <div className="panel m-3 flex items-baseline justify-between px-4 py-3">
                <span className="display">รวม</span>
                <span className="num display text-3xl">฿{baht(billTotal)}</span>
              </div>
              <p className="hint px-4 pb-4">
                {extras ? "ยังไม่รวมค่าบริการ " : ""}เมื่ออยากชำระเงิน เรียกพนักงานได้เลย
              </p>
            </article>
          )}
        </aside>
      </div>

      {tab === "menu" && count > 0 && (
        <div className="safe-b fixed min-[900px]:hidden inset-x-0 bottom-0 z-40 mx-auto max-w-3xl px-4 pt-2 sm:px-6">
          <button className="btn btn-brand btn-lg w-full justify-between" onClick={() => { setError(null); setOpen(true); }}>
            <span className="flex items-center gap-3">
              <span className="num grid h-8 min-w-8 place-items-center rounded-full bg-onbrand px-2 text-base font-bold text-brand">{count}</span>
              ดูตะกร้า
            </span>
            <span className="num display text-xl">฿{baht(total)}</span>
          </button>
        </div>
      )}

      <Sheet
        open={open}
        onClose={() => !sending && setOpen(false)}
        title="ตะกร้าของคุณ"
        footer={
          <div className="space-y-2">
            {error && <p role="alert" className="rounded-xl bg-chili-wash px-3 py-2 text-sm font-semibold text-chili-deep">{error}</p>}
            <button className="btn btn-brand btn-lg w-full justify-between" onClick={send} disabled={sending || count === 0} aria-busy={sending}>
              <span>{sending ? "กำลังส่ง…" : error ? "ลองส่งอีกครั้ง" : "ส่งออเดอร์ให้ครัว"}</span>
              <span className="num display text-xl">฿{baht(total)}</span>
            </button>
          </div>
        }
      >
        {lines.length === 0 ? (
          <EmptyState icon={<IconBag />} title="ตะกร้าว่าง" hint="แตะ “เพิ่ม” ที่เมนูที่อยากทาน" />
        ) : (
          <ul className="divide-y divide-line">
            {lines.map(([id, l]) => {
              const it = byId.get(id)!;
              return (
                <li key={id} className="py-3">
                  <div className="flex items-center gap-3">
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-sun-wash text-brand" aria-hidden="true"><ItemIcon item={it} categories={menu.categories} width={28} height={28} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="display leading-snug">{it.name}</p>
                      <p className="num text-sm text-ink-faint">฿{baht(it.price)} × {l.qty} = ฿{baht(it.price * l.qty)}</p>
                    </div>
                    <Stepper value={l.qty} onChange={(n) => setQty(id, n)} max={Math.min(stockOf(id), 20)} label={it.name} />
                  </div>
                  <input
                    className="field mt-2 !min-h-11 text-[.95rem]"
                    placeholder="ฝากบอกครัว เช่น ไม่เผ็ด"
                    maxLength={120}
                    value={l.note}
                    onChange={(e) => setCart((c) => ({ ...c, [id]: { ...l, note: e.target.value } }))}
                    aria-label={`หมายเหตุ ${it.name}`}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </Sheet>
    </div>
  );
}
