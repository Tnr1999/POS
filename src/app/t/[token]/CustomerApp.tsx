"use client";

import { useMemo, useRef, useState } from "react";
import { IconPlus, StatusMark, STATUS_TEXT } from "@/components/icons";
import { OnlineBanner } from "@/components/OnlineBanner";
import { Sheet } from "@/components/Sheet";
import { Stepper } from "@/components/Stepper";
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

  return (
    <div className="mx-auto min-h-dvh max-w-2xl pb-28">
      <OnlineBanner stale={stale} />
      <header className="flex items-end justify-between gap-3 px-5 pb-3 pt-6">
        <div className="min-w-0">
          <p className="text-sm font-bold text-ink-faint">เมนูอาหาร</p>
          <h1 className="display truncate text-3xl leading-tight">{shopName}</h1>
        </div>
        <p className="stamp shrink-0 text-xl">{data.table.name}</p>
      </header>

      <div className="sticky top-0 z-30 border-y border-line bg-paper/95 backdrop-blur-[2px]" role="tablist" aria-label="เมนูหรือออเดอร์">
        <div className="flex">
          {([["menu", "เมนู"], ["order", "ออเดอร์ของโต๊ะ"]] as const).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`display relative min-h-12 flex-1 border-b-[3px] px-3 text-[1.02rem] ${tab === k ? "border-chili text-ink" : "border-transparent text-ink-faint"}`}
            >
              {label}
              {k === "order" && billItems.length > 0 && <span className="num ml-1.5 rounded-sm bg-ink px-1.5 text-xs text-paper">{billItems.length}</span>}
            </button>
          ))}
        </div>
        {tab === "menu" && sections.length > 1 && (
          <nav className="flex gap-1.5 overflow-x-auto px-4 py-2" aria-label="หมวดหมู่">
            {sections.map((s) => (
              <a key={s.id} href={`#cat-${s.id}`} className="btn btn-sm shrink-0">{s.name}</a>
            ))}
          </nav>
        )}
      </div>

      {tab === "menu" ? (
        <main className="px-5">
          {sections.length === 0 && <p className="py-16 text-center text-ink-faint">ร้านยังไม่ได้ใส่เมนู</p>}
          {sections.map((s) => (
            <section key={s.id} id={`cat-${s.id}`} className="scroll-mt-32 pt-7">
              <h2 className="flex items-center gap-3 text-xl">
                {s.name}
                <span className="h-px flex-1 bg-ink/70" />
              </h2>
              <ul>
                {s.items.map((it) => {
                  const qty = qtyOf(it.id);
                  const left = stockOf(it.id);
                  const out = left <= 0;
                  return (
                    <li key={it.id} className="flex gap-3 border-b border-line/70 py-3.5 last:border-b-0">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <h3 className={`display text-[1.05rem] ${out ? "text-ink-faint line-through" : ""}`}>{it.name}</h3>
                          <span className="leader" aria-hidden="true" />
                          <span className="num display shrink-0">{baht(it.price)}</span>
                        </div>
                        <div className="mt-1 flex items-end gap-3">
                          <div className="min-w-0 flex-1 pb-1">
                            {it.description && <p className="text-[.92rem] leading-snug text-ink-faint">{it.description}</p>}
                            {(out || left <= 3) && <p className="text-sm font-bold text-chili-deep">{out ? "หมดแล้ว" : `เหลือ ${left} ที่สุดท้าย`}</p>}
                          </div>
                          {qty > 0 ? (
                            <Stepper value={qty} onChange={(n) => setQty(it.id, n)} max={Math.min(left, 20)} label={it.name} />
                          ) : (
                            <button className="btn" disabled={out} onClick={() => setQty(it.id, 1)} aria-label={`เพิ่ม ${it.name}`}>
                              <IconPlus width={18} height={18} /> เพิ่ม
                            </button>
                          )}
                        </div>
                      </div>
                      {it.imageUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={it.imageUrl} alt="" width={84} height={84} loading="lazy" decoding="async" referrerPolicy="no-referrer"
                          className="h-[84px] w-[84px] shrink-0 rounded-sm bg-paper-deep object-cover"
                          onError={(e) => { e.currentTarget.style.display = "none"; }} />
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </main>
      ) : (
        <main className="px-5 pt-6">
          {sentNote && (
            <p className="mb-4 rounded-md border-[1.5px] border-herb bg-herb-wash px-3 py-2 font-bold text-herb">ส่งออเดอร์ให้ครัวแล้ว กำลังเตรียมให้ครับ</p>
          )}
          {billItems.length === 0 ? (
            <div className="py-14 text-center">
              <p className="display text-xl">ยังไม่ได้สั่งอะไร</p>
              <button className="btn btn-ink mt-4" onClick={() => setTab("menu")}>ไปเลือกเมนู</button>
            </div>
          ) : (
            <article className="ticket">
              <header className="flex items-baseline justify-between px-4 pt-4">
                <h2 className="display text-2xl">{data.table.name}</h2>
                <p className="text-sm text-ink-faint">{unfinished > 0 ? `รออีก ${unfinished} รายการ` : "เสิร์ฟครบแล้ว"}</p>
              </header>
              <hr className="rule-dash mx-4 mt-3" />
              <ul className="px-4 py-2">
                {billItems.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 py-2">
                    <StatusMark status={i.status} size={22} />
                    <span className="min-w-0 flex-1">
                      <span className="num display">{i.qty}×</span> {i.name}
                      <span className="block text-xs text-ink-faint">{STATUS_TEXT[i.status]}</span>
                    </span>
                    <span className="num text-ink-soft">{baht(i.price * i.qty)}</span>
                  </li>
                ))}
              </ul>
              <hr className="rule-dash mx-4" />
              <div className="flex items-baseline justify-between px-4 py-3">
                <span className="display">รวม</span>
                <span className="num display text-3xl">฿{baht(billTotal)}</span>
              </div>
              <p className="px-4 pb-4 text-sm text-ink-faint">
                {extras ? "ยังไม่รวมค่าบริการ/ภาษี (ถ้ามี) " : ""}เมื่ออยากชำระเงิน เรียกพนักงานได้เลย
              </p>
            </article>
          )}
        </main>
      )}

      {tab === "menu" && count > 0 && (
        <div className="safe-b fixed inset-x-0 bottom-0 z-40 mx-auto max-w-2xl px-4 pt-2">
          <button className="btn btn-chili btn-lg w-full justify-between" onClick={() => { setError(null); setOpen(true); }}>
            <span>ตะกร้า · <span className="num">{count}</span> รายการ</span>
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
            {error && <p role="alert" className="font-bold text-chili-deep">{error}</p>}
            <button className="btn btn-chili btn-lg w-full justify-between" onClick={send} disabled={sending || count === 0}>
              <span>{sending ? "กำลังส่ง…" : error ? "ลองส่งอีกครั้ง" : "ส่งออเดอร์ให้ครัว"}</span>
              <span className="num display text-xl">฿{baht(total)}</span>
            </button>
          </div>
        }
      >
        {lines.length === 0 ? (
          <p className="py-8 text-center text-ink-faint">ตะกร้าว่าง</p>
        ) : (
          <ul className="divide-y divide-line">
            {lines.map(([id, l]) => {
              const it = byId.get(id)!;
              return (
                <li key={id} className="py-3">
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="display">{it.name}</p>
                      <p className="num text-sm text-ink-faint">฿{baht(it.price)} × {l.qty} = ฿{baht(it.price * l.qty)}</p>
                    </div>
                    <Stepper value={l.qty} onChange={(n) => setQty(id, n)} max={Math.min(stockOf(id), 20)} label={it.name} />
                  </div>
                  <input
                    className="field mt-2 !min-h-10 text-[.95rem]"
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
