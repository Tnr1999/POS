"use client";

import { useMemo, useRef, useState } from "react";
import { IconBag, IconCheck, IconChevronLeft, IconPlus } from "@/components/icons";
import { OnlineBanner } from "@/components/OnlineBanner";
import { Sheet } from "@/components/Sheet";
import { EmptyState } from "@/components/ui";
import { ItemIcon } from "@/components/FoodIcon";
import { MenuImg } from "@/components/MenuImg";
import { CARD_SHADOW, tintFor } from "@/components/pos/MenuCard";
import { baht } from "@/lib/money";
import { useLive } from "@/lib/useLive";
import type { Menu } from "@/server/catalog";
import type { CustomerData } from "@/server/live";

type Cart = Record<string, { qty: number; note: string }>;
type Live = CustomerData & { v?: string };

export function CustomerApp({ token, shopName, menu, initial, extras }: { token: string; shopName: string; menu: Menu; initial: CustomerData; extras: boolean }) {
  const { data, stale, refresh } = useLive<Live>(`/api/live/t/${token}`, initial, 5000);
  // Phones: the menu, or the order tracker (a page of its own, not a tab). Wide screens show both, with the cart/tracker on the right.
  const [view, setView] = useState<"menu" | "track">("menu");
  const [side, setSide] = useState<"cart" | "order">(initial.order?.items.length ? "order" : "cart");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  const [doneOpen, setDoneOpen] = useState(false);
  const [cart, setCart] = useState<Cart>({});
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentNote, setSentNote] = useState(0);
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
  // Three steps for the customer: the kitchen is on it (waiting + cooking), on its way to the table, served.
  const cook = billItems.filter((i) => i.status === "PENDING" || i.status === "PREPARING");
  const ready = billItems.filter((i) => i.status === "READY");
  const served = billItems.filter((i) => i.status === "SERVED");
  const tracked = cook.length + ready.length + served.length;

  const allSections = useMemo(() => {
    const groups = menu.categories
      .map((c) => ({ id: c.id, name: c.name, items: menu.items.filter((i) => i.categoryId === c.id) }))
      .filter((g) => g.items.length > 0);
    const rest = menu.items.filter((i) => !i.categoryId);
    return rest.length ? [...groups, { id: "other", name: "อื่น ๆ", items: rest }] : groups;
  }, [menu]);
  const needle = q.trim().toLowerCase();
  const sections = useMemo(
    () => allSections
      .filter((g) => cat === "all" || g.id === cat)
      .map((g) => ({ ...g, items: needle ? g.items.filter((i) => `${i.name} ${i.description ?? ""}`.toLowerCase().includes(needle)) : g.items }))
      .filter((g) => g.items.length > 0),
    [allSections, cat, needle],
  );

  function setQty(id: string, qty: number) {
    setSide("cart"); // adding something brings the cart forward on wide screens
    setCart((c) => ({ ...c, [id]: { note: c[id]?.note ?? "", qty: Math.max(0, Math.min(qty, stockOf(id), 20)) } }));
  }

  async function send() {
    if (sending || lines.length === 0) return;
    setSending(true);
    setError(null);
    const sentCount = lines.length;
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
      setView("track");
      setSide("order");
      setSentNote(sentCount);
      void refresh(); // show the new bill immediately, don't wait for the next poll
    } catch {
      // Same submissionId on the retry, so if the first one actually got through nothing doubles up.
      setError("ส่งไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วกดส่งอีกครั้ง ตะกร้ายังอยู่ครบ");
    } finally {
      setSending(false);
    }
  }

  const dot = { cook: "bg-mustard", ready: "bg-brand", done: "bg-herb" } as const;
  const when = (iso: string) => new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
  const openCart = () => { setError(null); setOpen(true); };

  const byName = useMemo(() => new Map(menu.items.map((i) => [i.name, i])), [menu.items]);
  /** a small picture (or the category tint + icon) so a line is recognisable at a glance */
  const thumb = (it: (typeof menu.items)[number] | undefined, name: string) => (
    <span className={`relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl ${tintFor(menu.categories, it?.categoryId)}`} aria-hidden="true">
      {it ? <MenuImg src={it.imageUrl} width={88} height={88} decoding="async" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover" fallback={<ItemIcon item={it} categories={menu.categories} width={26} height={26} className="opacity-80" />} /> : <span className="text-sm font-semibold">{name.charAt(0)}</span>}
    </span>
  );
  const trackLine = (i: (typeof billItems)[number]) => (
    <li key={i.id} className="flex items-center gap-3 border-t border-line py-2.5 first:border-t-0">
      {thumb(byName.get(i.name), i.name)}
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-snug [overflow-wrap:anywhere]"><span className="num">{i.qty}×</span> {i.name}</span>
        <span className="num block text-sm text-ink-faint">สั่ง {when(i.createdAt)}{i.note ? <> · <em className="not-italic text-brand-deep">{i.note}</em></> : null}</span>
      </span>
      <span className="num shrink-0 font-semibold text-ink-soft">฿{baht(i.price * i.qty)}</span>
    </li>
  );
  const group = (key: "cook" | "ready", label: string, list: typeof billItems) =>
    list.length > 0 && (
      <section className="surface px-4 pb-2 pt-1" aria-label={label}>
        <h3 className="flex min-h-10 items-center gap-2 text-base font-bold"><i className={`inline-block h-2 w-2 rounded-full ${dot[key]}`} aria-hidden="true" />{label}<span className="num font-normal text-ink-faint">{list.length}</span></h3>
        <ul>{list.map(trackLine)}</ul>
      </section>
    );

  const track = (
    <div className="flex flex-col gap-3">
      {sentNote > 0 && (
        <p role="status" className="flex items-center gap-3 rounded-2xl bg-herb-wash px-4 py-3 font-semibold text-herb">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-herb text-white"><IconCheck width={18} height={18} aria-hidden="true" /></span>
          <span>ส่งให้ครัวแล้ว {sentNote} รายการ<small className="block font-normal">ไม่ต้องกดซ้ำ หน้านี้อัปเดตเองว่าแต่ละจานถึงไหนแล้ว</small></span>
        </p>
      )}
      {tracked === 0 ? (
        <EmptyState icon={<IconBag />} title="ยังไม่ได้สั่งอะไร" hint="เลือกเมนูที่อยากทาน แล้วส่งให้ครัวได้เลย" />
      ) : (
        <>
          <div className="surface px-4 pb-3 pt-4" aria-label="ความคืบหน้า">
            <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-paper-deep" aria-hidden="true">
              <i className="block h-full bg-mustard" style={{ width: `${(cook.length / tracked) * 100}%` }} />
              <i className="block h-full bg-brand" style={{ width: `${(ready.length / tracked) * 100}%` }} />
              <i className="block h-full bg-herb" style={{ width: `${(served.length / tracked) * 100}%` }} />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {([["cook", "ครัวกำลังทำ", cook.length], ["ready", "กำลังยกมา", ready.length], ["done", "เสิร์ฟแล้ว", served.length]] as const).map(([k, label, n]) => (
                <p key={k} className="flex flex-col"><b className="num text-2xl font-semibold leading-tight">{n}</b><span className="text-sm text-ink-soft"><i className={`mr-1.5 inline-block h-2 w-2 rounded-full ${dot[k]}`} aria-hidden="true" />{label}</span></p>
              ))}
            </div>
          </div>
          {group("ready", "เสร็จแล้ว กำลังยกมา", ready)}
          {group("cook", "ครัวกำลังทำ", cook)}
          {served.length > 0 && (
            <section className="surface px-4 pb-1" aria-label="เสิร์ฟแล้ว">
              <button type="button" className="flex min-h-12 w-full items-center gap-2 text-left text-base font-bold" aria-expanded={doneOpen || cook.length + ready.length === 0} onClick={() => setDoneOpen((o) => !o)}>
                <i className={`inline-block h-2 w-2 rounded-full ${dot.done}`} aria-hidden="true" />เสิร์ฟแล้ว<span className="num font-normal text-ink-faint">{served.length}</span>
                <span className="ml-auto text-sm font-normal text-ink-faint">{doneOpen || cook.length + ready.length === 0 ? "ซ่อน" : "ดู"}</span>
              </button>
              {(doneOpen || cook.length + ready.length === 0) && <ul>{served.map(trackLine)}</ul>}
            </section>
          )}
          <div className="surface px-4 py-3">
            <p className="flex items-baseline justify-between"><span className="font-semibold">รวมทั้งโต๊ะ</span><span className="num display text-3xl">฿{baht(billTotal)}</span></p>
            <p className="hint mt-1">{extras ? "ยังไม่รวมค่าบริการ " : ""}เมื่ออยากชำระเงิน เรียกพนักงานได้เลย</p>
          </div>
        </>
      )}
    </div>
  );

  const cartList = lines.length === 0 ? (
    <EmptyState icon={<IconBag />} title="ตะกร้าว่าง" hint="แตะ + ที่เมนูที่อยากทาน" />
  ) : (
    <ul className="divide-y divide-line">
      {lines.map(([id, l]) => {
        const it = byId.get(id)!;
        return (
          <li key={id} className="py-3">
            <div className="flex items-center gap-3">
              {thumb(it, it.name)}
              <div className="min-w-0 flex-1">
                <p className="font-semibold leading-snug [overflow-wrap:anywhere]">{it.name}</p>
                <p className="num text-sm text-ink-faint">฿{baht(it.price)} × {l.qty} = <span className="font-semibold text-ink">฿{baht(it.price * l.qty)}</span></p>
              </div>
              <span className="flex h-10 shrink-0 items-center rounded-full bg-paper-deep">
                <button type="button" className="grid h-10 w-10 place-items-center rounded-full hover:bg-line" onClick={() => setQty(id, l.qty - 1)} aria-label={`ลด ${it.name}`}><span aria-hidden="true" className="text-xl leading-none">−</span></button>
                <b className="num min-w-6 text-center" aria-live="polite">{l.qty}</b>
                <button type="button" className="grid h-10 w-10 place-items-center rounded-full hover:bg-line disabled:opacity-40" disabled={l.qty >= Math.min(stockOf(id), 20)} onClick={() => setQty(id, l.qty + 1)} aria-label={`เพิ่ม ${it.name}`}><IconPlus width={18} height={18} aria-hidden="true" /></button>
              </span>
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
  );

  const sendBlock = (
    <div className="space-y-2">
      {lines.length > 0 && <p className="flex items-start gap-2 text-sm text-ink-soft"><span aria-hidden="true">ⓘ</span>ส่งแล้วแก้ไขหรือยกเลิกเองไม่ได้ ถ้าอยากเปลี่ยน เรียกพนักงานได้เลย</p>}
      {error && <p role="alert" className="rounded-md bg-chili-wash px-3 py-2 text-sm font-semibold text-chili-deep">{error}</p>}
      <p className="flex items-baseline justify-between"><span className="font-semibold">รวม <small className="font-normal text-ink-faint">{count} ชิ้น</small></span><span className="num display text-3xl">฿{baht(total)}</span></p>
      <button className="btn btn-brand btn-lg w-full" onClick={send} disabled={sending || count === 0} aria-busy={sending}>
        {sending ? "กำลังส่ง…" : error ? "ลองส่งอีกครั้ง" : "ส่งให้ครัวเลย"}
      </button>
    </div>
  );

  const menuView = (
    <>
      <header className="flex items-center gap-3 px-4 pb-1.5 pt-5 sm:px-7 sm:pt-6">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-brand text-lg font-bold text-onbrand" aria-hidden="true">{shopName.trim().charAt(0) || "ร"}</span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-ink-faint">สั่งอาหารที่โต๊ะ</p>
          <h1 className="truncate text-xl font-bold leading-[1.45] sm:text-[1.375rem]">{shopName}</h1>
        </div>
        <span className="flex h-10 shrink-0 items-center rounded-full bg-brand-wash px-4 font-bold text-brand-deep">{data.table.name}</span>
      </header>

      {tracked === 0 && count === 0 && (
        <p className="mx-4 mt-1 flex items-start gap-2.5 rounded-2xl bg-slip px-4 py-3 text-sm text-ink-soft ring-1 ring-line sm:mx-7">
          <span aria-hidden="true" className="text-brand">ⓘ</span>
          <span>เลือกเมนูได้เลย กด + ใส่ตะกร้า แล้วกดสั่ง ครัวจะได้รับทันที อาหารมาเสิร์ฟที่ <b>{data.table.name}</b></span>
        </p>
      )}

      {tracked > 0 && (
        <button type="button" onClick={() => setView("track")} className="mx-4 mt-2 flex min-h-14 w-[calc(100%-2rem)] items-center gap-3 rounded-2xl bg-ink px-4 py-2 text-left text-paper sm:mx-7 sm:w-[calc(100%-3.5rem)] lg:hidden">
          <span className="min-w-0 flex-1">
            <b className="block text-sm font-semibold">ออเดอร์ของโต๊ะ · {tracked} รายการ</b>
            <span className="flex flex-wrap gap-x-3 text-[0.8125rem] text-paper/75">
              {cook.length > 0 && <span><i className={`mr-1.5 inline-block h-2 w-2 rounded-full ${dot.cook}`} aria-hidden="true" />กำลังทำ {cook.length}</span>}
              {ready.length > 0 && <span><i className={`mr-1.5 inline-block h-2 w-2 rounded-full ${dot.ready}`} aria-hidden="true" />กำลังยกมา {ready.length}</span>}
              {served.length > 0 && <span><i className={`mr-1.5 inline-block h-2 w-2 rounded-full ${dot.done}`} aria-hidden="true" />เสิร์ฟแล้ว {served.length}</span>}
            </span>
          </span>
          <span className="shrink-0 rounded-xl bg-paper/15 px-3 py-2 text-sm font-semibold">ดู</span>
        </button>
      )}

      <div className="sticky top-0 z-20 bg-paper px-4 pb-2 pt-3 sm:px-7">
        <label className="flex h-11 items-center gap-2 rounded-full border border-line bg-slip pl-4 pr-1.5 text-ink-faint">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></svg>
          <input type="search" inputMode="search" enterKeyHint="search" className="h-11 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-faint" placeholder="ค้นหาเมนู" aria-label="ค้นหาเมนู" value={q} onChange={(e) => setQ(e.target.value)} />
          {q && <button type="button" className="grid h-9 w-9 place-items-center rounded-full bg-paper-deep text-ink-soft" onClick={() => setQ("")} aria-label="ล้างคำค้น">✕</button>}
        </label>
        {allSections.length > 1 && (
          <div className="hscroll -mx-4 mt-2.5 flex gap-2 overflow-x-auto px-4 pb-0.5 sm:-mx-7 sm:px-7" role="toolbar" aria-label="หมวด">
            {[{ id: "all", name: "ทั้งหมด", n: menu.items.length }, ...allSections.map((g) => ({ id: g.id, name: g.name, n: g.items.length }))].map((c) => (
              <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}
                className={`inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-semibold ${cat === c.id ? "bg-ink text-paper" : "bg-slip text-ink-soft ring-1 ring-line"}`}>
                {c.name} <span className={`num text-[0.8125rem] font-normal ${cat === c.id ? "text-paper/70" : "text-ink-faint"}`}>{c.n}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <main className="px-4 pb-6 sm:px-7">
        {allSections.length === 0 && <div className="mt-8"><EmptyState icon={<IconBag />} title="ร้านยังไม่ได้ใส่เมนู" hint="กรุณาเรียกพนักงานเพื่อสั่งอาหาร" /></div>}
        {allSections.length > 0 && sections.length === 0 && <p className="my-10 text-center text-ink-faint"><b className="mb-1 block text-base text-ink">ไม่เจอ “{q}”</b>ลองพิมพ์คำอื่น หรือถามพนักงานได้เลย</p>}
        {sections.map((c) => (
          <section key={c.id} className="pt-3" aria-labelledby={`h-${c.id}`}>
            <h2 id={`h-${c.id}`} className="mb-2.5 flex items-baseline gap-2 px-0.5 text-lg font-bold">{c.name} <span className="text-[0.8125rem] font-medium text-ink-faint">{c.items.length} เมนู</span></h2>
            <ul className="grid grid-cols-2 gap-3 sm:gap-3.5 sm:[grid-template-columns:repeat(auto-fill,minmax(min(100%,10.5rem),1fr))] lg:[grid-template-columns:repeat(auto-fill,minmax(min(100%,11.25rem),1fr))]">
              {c.items.map((it) => {
                const qty = qtyOf(it.id);
                const left = stockOf(it.id);
                const out = left <= 0;
                return (
                  <li key={it.id} className={`relative flex flex-col overflow-hidden rounded-[16px] bg-slip ${CARD_SHADOW} ${qty > 0 ? "ring-2 ring-brand" : ""}`}>
                    <div className="relative">
                    <div className={`relative grid aspect-[4/3] place-items-center overflow-hidden bg-paper-deep ${out ? "opacity-50 grayscale" : ""}`}>
                      <MenuImg src={it.imageUrl} width={360} height={288} decoding="async" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover"
                        fallback={<span className={`absolute inset-0 grid place-items-center ${tintFor(menu.categories, it.categoryId)}`}><ItemIcon item={it} categories={menu.categories} width={48} height={48} className="opacity-80" /></span>} />
                    </div>
                    {!out && left <= 3 && <span className="num absolute bottom-2 left-2 whitespace-nowrap rounded-full bg-chili-wash px-2.5 py-1 text-xs font-semibold leading-none text-chili-deep">เหลือ {left}</span>}
                    {out && <span className="absolute bottom-2 left-2 whitespace-nowrap rounded-full bg-ink px-2.5 py-1 text-xs font-semibold leading-none text-paper">หมดแล้ว</span>}
                    {!out && qty === 0 && (
                      <button type="button" className="absolute right-2 bottom-2 grid h-11 w-11 place-items-center rounded-full bg-slip text-brand shadow-[0_6px_14px_-6px_rgba(43,34,25,.45)] ring-1 ring-line active:scale-95" onClick={() => setQty(it.id, 1)} aria-label={`เพิ่ม ${it.name}`}>
                        <IconPlus width={22} height={22} aria-hidden="true" />
                      </button>
                    )}
                    {!out && qty > 0 && (
                      <span className="absolute right-2 bottom-2 flex h-11 items-center rounded-full bg-brand text-white shadow-[0_8px_16px_-8px_rgba(176,74,36,.9)]">
                        <button type="button" className="grid h-11 w-11 place-items-center rounded-full" onClick={() => setQty(it.id, qty - 1)} aria-label={`ลด ${it.name}`}><span aria-hidden="true" className="text-xl leading-none">−</span></button>
                        <b className="num min-w-[1.125rem] text-center" aria-live="polite">{qty}</b>
                        <button type="button" className="grid h-11 w-11 place-items-center rounded-full disabled:opacity-40" disabled={qty >= Math.min(left, 20)} onClick={() => setQty(it.id, qty + 1)} aria-label={`เพิ่ม ${it.name}`}><IconPlus width={20} height={20} aria-hidden="true" /></button>
                      </span>
                    )}
                    </div>
                    <h3 className={`line-clamp-2 min-h-[2.375rem] px-3 pt-2 text-[0.9375rem] font-semibold leading-snug ${out ? "text-ink-faint" : ""}`}>{it.name}</h3>
                    <p className={`num px-3 pb-3 pt-0.5 text-sm font-medium ${out ? "text-ink-faint line-through" : "text-ink-soft"}`}>฿{baht(it.price)}</p>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </main>
    </>
  );

  return (
    <div className="min-h-dvh lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1fr)_23.75rem] lg:overflow-hidden 2xl:grid-cols-[minmax(0,1fr)_26.25rem]">
      <OnlineBanner stale={stale} />

      {/* phone: the tracker is a page of its own; wide: the menu is always there */}
      <div className={`${view === "track" ? "max-lg:hidden" : ""} pb-[calc(var(--sab)+6rem)] lg:min-h-0 lg:overflow-y-auto lg:pb-8`}>
        <div className="mx-auto max-w-[75rem]">{menuView}</div>
      </div>

      <div className={`${view === "track" ? "" : "hidden"} min-h-dvh lg:hidden`}>
        <div className="mx-auto max-w-xl">
          <div className="sticky top-0 z-20 flex items-center gap-1 bg-paper px-2.5 py-2.5">
            <button type="button" className="btn btn-quiet !min-h-11 !pl-1" onClick={() => { setView("menu"); setSentNote(0); }}><IconChevronLeft width={20} height={20} aria-hidden="true" /> เมนู</button>
            <h1 className="min-w-0 flex-1 truncate text-lg font-bold">ออเดอร์ของ{data.table.name}</h1>
          </div>
          <div className="px-4 pb-[calc(var(--sab)+6rem)]">{track}</div>
          <div className="no-print safe-b fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-paper from-70% to-transparent px-3 pt-3">
            <button className="btn btn-brand btn-lg mx-auto flex w-full max-w-xl" onClick={() => { setView("menu"); setSentNote(0); }}>สั่งเพิ่ม</button>
          </div>
        </div>
      </div>

      {/* wide: cart and tracker stay on the right */}
      <aside className="hidden min-h-0 flex-col border-l border-line bg-slip lg:flex" aria-label="ตะกร้าและออเดอร์ของโต๊ะ">
        <div className="border-b border-line px-4 pb-3 pt-4">
          <div className="seg w-full" role="group" aria-label="ตะกร้าหรือออเดอร์">
            <button type="button" aria-pressed={side === "cart"} className="!flex flex-1 justify-center gap-1.5" onClick={() => setSide("cart")}>ตะกร้า {count > 0 && <span className="num grid h-[1.375rem] min-w-[1.375rem] place-items-center rounded-full bg-brand px-1.5 text-xs text-white">{count}</span>}</button>
            <button type="button" aria-pressed={side === "order"} className="!flex flex-1 justify-center gap-1.5" onClick={() => setSide("order")}>ออเดอร์ของโต๊ะ {tracked > 0 && <span className="num grid h-[1.375rem] min-w-[1.375rem] place-items-center rounded-full bg-brand px-1.5 text-xs text-white">{tracked}</span>}</button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">{side === "cart" ? cartList : track}</div>
        {side === "cart" && <div className="safe-b border-t border-line px-4 pt-3">{sendBlock}</div>}
      </aside>

      {/* phone: the cart bar */}
      {view === "menu" && count > 0 && (
        <div className="no-print safe-b fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-paper from-70% to-transparent px-3 pt-3 lg:hidden">
          <button type="button" className="mx-auto flex h-[3.75rem] w-full max-w-[35rem] items-center gap-3 rounded-[18px] bg-brand pl-3.5 pr-2.5 font-semibold text-white shadow-[0_12px_26px_-12px_rgba(176,74,36,.95)]" onClick={openCart}>
            <span className="num grid h-[2.125rem] w-[2.125rem] place-items-center rounded-full bg-white/20">{count}</span>
            <span className="flex-1 text-left leading-tight">ดูตะกร้า<small className="block text-xs font-medium opacity-85">ยังไม่ได้สั่ง</small></span>
            <span className="num flex h-11 items-center rounded-[13px] bg-white/15 px-3.5 text-[0.9375rem]">฿{baht(total)}</span>
          </button>
        </div>
      )}

      <div className="lg:hidden">
        <Sheet open={open} onClose={() => !sending && setOpen(false)} title="ตะกร้าของคุณ" footer={sendBlock}>
          {cartList}
        </Sheet>
      </div>
    </div>
  );
}
