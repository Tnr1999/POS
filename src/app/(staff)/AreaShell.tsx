"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { IconBag, IconChart, IconGear, IconPot, IconReceipt, IconReport, IconStore, IconTable, IconTent } from "@/components/icons";
import { useLastBooth } from "@/lib/lastBooth";
import type { Role } from "@/lib/auth";
import { AccountMenu } from "./AccountMenu";
import { letterOf } from "@/lib/letter";
import { shopDayOf } from "@/lib/shopDay";

export type Area = "shop" | "event";
type Item = { /** false: not on the phone bar */ phone?: boolean; href: string; label: string; icon: React.ReactNode; owner?: boolean; /** wears the red low-stock count */ stock?: boolean; /** wears the red count of dishes waiting to be carried out */ serve?: boolean; active: (p: string) => boolean };

/** Every management screen of either side keeps "จัดการ" lit. */
const MANAGE = /^\/(shop|event)\/(manage|menu|tables|booths|settings)(\/|$)/;
const AREA_SHORT = { shop: "ร้าน", event: "บูธ" } as const;
const AREA_NAME = { shop: "ร้านอาหาร", event: "ออกบูธ" } as const;

/**
 * Rail (tablet / desktop) and phone bar share one list; `phone: false` keeps an entry off the phone bar (it is reached from "ฉัน" there).
 * Stock is a tab of "จัดการ" (the low-stock count sits on that entry); the shop's "รอเสิร์ฟ" lives on the floor plan.
 */
function navFor(area: Area, boothHref: string, boothId: string | null, bills = false): Item[] {
  if (area === "shop") {
    return [
      { href: "/shop", label: "โต๊ะ", icon: <IconTable />, serve: true, active: (p) => p === "/shop" || p.startsWith("/shop/bills") },
      { href: "/shop/kitchen", label: "ครัว", icon: <IconPot />, owner: true, active: (p) => p.startsWith("/shop/kitchen") },
      { href: "/shop/close", label: "ปิดร้าน", icon: <IconStore />, active: (p) => p.startsWith("/shop/close") },
      { href: "/shop/manage", label: "จัดการ", icon: <IconGear />, owner: true, stock: true, phone: false, active: (p) => MANAGE.test(p) || p.startsWith("/shop/stock") },
      { href: "/shop/reports", label: "รายงาน", icon: <IconReport />, owner: true, phone: false, active: (p) => p.startsWith("/shop/reports") },
    ];
  }
  return [
    { href: boothId ? `/event/${boothId}` : "/event", label: "ขาย", icon: <IconBag />, active: (p) => (p === "/event" || (/^\/event\/[^/]+$/.test(p) && !/^\/event\/(reports|manage|menu|stock|booths|settings)$/.test(p)) && !bills) },
    { href: boothId ? `/event/${boothId}?bills=1` : "/event", label: "บิล", icon: <IconReceipt />, active: (p) => bills && /^\/event\/[^/]+$/.test(p) },
    { href: boothHref, label: "สรุป", icon: <IconChart />, active: (p) => /^\/event\/[^/]+\/summary/.test(p) },
    { href: "/event/manage", label: "จัดการ", icon: <IconGear />, owner: true, stock: true, phone: false, active: (p) => MANAGE.test(p) || p.startsWith("/event/stock") },
    { href: "/event/reports", label: "รายงาน", icon: <IconReport />, owner: true, phone: false, active: (p) => p.startsWith("/event/reports") },
  ];
}

/* A rail entry: line icon + label; the current screen gets a soft beige block around both. */
const rail = "group relative flex w-full flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2.5 lowh:min-h-11 lowh:py-1.5 text-[0.75rem] font-medium leading-[1.3] text-ink-soft transition-colors hover:text-ink";
const railOn = "!bg-paper-deep !text-ink font-bold";

/** A red count dot on the corner of an icon, like an app-icon notification badge; nothing is drawn for 0. */
function CountBadge({ n, what = "เมนูใกล้หมดหรือหมด" }: { n: number; what?: string }) {
  if (n <= 0) return null;
  return <span className="num absolute -right-3.5 -top-2.5 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-[#d32f2f] px-1 text-[0.6875rem] font-bold leading-none text-white ring-2 ring-rail"><span aria-hidden="true">{n > 99 ? "99+" : n}</span><span className="sr-only">{what} {n} รายการ</span></span>;
}

/** Dishes waiting to be carried out (shop only), refreshed every 10 seconds while the tab is visible. */
function useServeCount(on: boolean) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on) return;
    let stop = false;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/live/serve", { cache: "no-store" });
        if (r.ok && !stop) setN(((await r.json()) as { count: number }).count);
      } catch { /* offline: keep the last number */ }
    };
    void tick();
    const id = setInterval(tick, 10000);
    const vis = () => void tick();
    document.addEventListener("visibilitychange", vis);
    return () => { stop = true; clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, [on]);
  return n;
}

/** What the top bar calls each top-level screen (the till and the floor draw their own header). */
const TITLES: [RegExp, string][] = [
  [/^\/shop\/?$/, "ผังโต๊ะ"], [/^\/event\/?$/, "เลือกบูธของเครื่องนี้"], [/^\/(shop|event)\/reports/, "รายงาน"], [/^\/shop\/close/, "ปิดร้าน"], [/^\/(shop|event)\/stock/, "จัดการ"], [/^\/shop\/kitchen/, "ครัว"],
  [/^\/(shop|event)\/manage/, "จัดการ"], [/^\/(shop|event)\/menu/, "จัดการ"], [/^\/shop\/tables/, "จัดการ"], [/^\/event\/booths/, "จัดการ"],
  [/^\/(shop|event)\/settings/, "จัดการ"], [/^\/event\/[^/]+\/summary/, "สรุปยอดวันนี้"], [/^\/shop\/bills/, "บิล"],
];

/** Title on the left; today's date, who is signed in (and which device) and their initial on the right. */
function useInfo() {
  const snap = useSyncExternalStore(() => () => {}, () => {
    const date = new Date(`${shopDayOf(Date.now())}T12:00:00+07:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" }); // the shop day, not the calendar day
    let n: string | null = null;
    try { n = localStorage.getItem("pos-device-no"); } catch { /* private mode */ }
    return `${date}|${n ? ` · เครื่อง ${n}` : ""}`;
  }, () => "|");
  const [date, device] = snap.split("|");
  return { date, device };
}

/** Tablet menu bar: who is signed in and which device ("แบงค์ · เครื่อง 2"). */
function TopInfo({ me }: { me: string }) {
  const { device } = useInfo();
  return <span className="hidden whitespace-nowrap text-sm text-ink-soft sm:inline">{me}{device}</span>;
}

function TopBar({ title, me }: { title: string; me: string }) {
  const info = useInfo();
  return (
    <div className="no-print flex h-14 items-center gap-3 px-4 sm:px-6 lg:h-[4.5rem] lg:px-7 topnav:h-[3.75rem] wide:sticky wide:top-0 wide:z-20 wide:border-b wide:border-line wide:bg-slip">
      <p role="presentation" className="mr-auto min-w-0 truncate text-[1.375rem] font-bold leading-[1.4] lg:text-[1.625rem]">{title}</p>
      <span className="num hidden whitespace-nowrap text-sm text-ink-soft sm:inline topnav:!hidden">{info.date}</span>
      <span className="hidden whitespace-nowrap text-sm text-ink-soft sm:inline topnav:!hidden">{me}{info.device}</span>
      <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-paper-deep text-sm font-bold text-ink-soft max-sm:hidden topnav:!hidden">{letterOf(me)}</span>
      <span className="num whitespace-nowrap text-sm text-ink-soft sm:hidden">{info.date}</span>
    </div>
  );
}

export function AreaShell({ area, role, shopName, userName, switchable = false, lowStock = 0, kitchenOnly = false, children }: { area: Area; role: Role; shopName: string; userName?: string | null; switchable?: boolean; lowStock?: number; /** the kitchen role: one screen, the queue */ kitchenOnly?: boolean; children: React.ReactNode }) {
  const path = usePathname();
  // on the booth sell page the "บิล" entry opens the list in place (no page load, so it works with no signal)
  const billsHere = (e: React.MouseEvent, label: string) => {
    if (!/^\/event\/[^/]+$/.test(path)) return;
    if (label === "บิล") { e.preventDefault(); window.dispatchEvent(new Event("pos-open-bills")); }
    else if (label === "ขาย" && bills) { e.preventDefault(); window.dispatchEvent(new Event("pos-close-bills")); }
  };
  const bills = useSearchParams().get("bills") === "1";
  const serveCount = useServeCount(area === "shop" && !kitchenOnly);
  const owner = role === "OWNER";
  // "สรุป" opens the booth this device sold at last; with none remembered it goes to the booth picker.
  const last = useLastBooth();
  const boothHref = last ? `/event/${last.id}/summary` : "/event";

  const items: Item[] = kitchenOnly
    ? [{ href: "/shop/kitchen", label: "คิวครัว", icon: <IconPot />, active: (p) => p.startsWith("/shop/kitchen") }]
    : navFor(area, boothHref, last?.id ?? null, bills).filter((i) => owner || !i.owner);
  const badge = area === "event" ? <IconTent width={24} height={24} /> : <IconPot width={24} height={24} />;
  const other = area === "shop" ? "event" : "shop";
  const otherArea = switchable ? { href: `/${other}`, label: `สลับไป${AREA_NAME[other]}` } : null;
  const topTitle = kitchenOnly ? null : TITLES.find(([re]) => re.test(path))?.[1] ?? null;
  const me = userName || (owner ? "เจ้าของ" : "พนักงาน");

  return (
    <div data-area={area} className="min-h-dvh short:grid short:max-lg:grid-cols-[4rem_1fr] lg:grid lg:grid-cols-[6rem_1fr] topnav:block print:block">
      <a href="#main" className="skip-link no-print">ข้ามไปเนื้อหา</a>

      {/* tablet: top menu bar */}
      <header className="no-print sticky top-0 z-30 hidden h-16 items-center gap-3 border-b border-line bg-slip px-4 topnav:flex">
        {area === "event" && <span id="topnav-lead" className="peer flex shrink-0 empty:hidden" />}
        <span className={`shrink-0 items-center gap-2 pr-1 flex peer-[:not(:empty)]:hidden`}><span className="grid h-8 w-8 place-items-center rounded-[10px] bg-brand text-onbrand" aria-hidden="true">{area === "event" ? <IconTent width={18} height={18} /> : <IconStore width={18} height={18} />}</span><span className="whitespace-nowrap text-[0.9375rem] font-bold">{AREA_SHORT[area]}</span></span>
        <nav className="hscroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto" aria-label="เมนูหลัก">
          {items.map((i) => {
            const on = i.active(path);
            return (
              <Link key={i.label} href={i.href} onClick={(e) => billsHere(e, i.label)} aria-current={on ? "page" : undefined}
                className={`relative inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-[0.9375rem] transition-colors hover:text-ink ${on ? "bg-paper-deep font-bold text-ink" : "font-medium text-ink-soft"}`}>
                {i.label}
                {i.stock && lowStock > 0 && <span className="num grid h-5 min-w-5 place-items-center rounded-full bg-[#a63a23] px-1.5 text-xs font-bold text-white" aria-label={`ใกล้หมด ${lowStock}`}>{lowStock}</span>}
                {i.serve && serveCount > 0 && <span className="num grid h-5 min-w-5 place-items-center rounded-full bg-[#a63a23] px-1.5 text-xs font-bold text-white" aria-label={`จานรอเสิร์ฟ ${serveCount}`}>{serveCount}</span>}
              </Link>
            );
          })}
        </nav>
        <TopInfo me={me} />
        <AccountMenu name={me} roleLabel={owner ? "เจ้าของ" : "พนักงาน"} otherArea={otherArea} placement="top" />
      </header>

      {/* tablet / desktop rail */}
      <aside className="no-print sticky top-0 z-30 hidden h-dvh flex-col items-center overflow-y-auto border-r border-line bg-rail px-2 py-4 text-ink lg:flex topnav:!hidden lowh:py-2 short:flex short:px-1 short:py-2" aria-label={`${shopName} · ${AREA_NAME[area]}`}>
        <div className="mb-4 flex w-full flex-col items-center gap-1 text-center lowh:mb-2 short:mb-2 short:max-lg:hidden">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand text-onbrand" aria-hidden="true">{badge}</span>
          <span className="whitespace-nowrap text-[0.75rem] font-bold leading-[1.45] short:max-lg:sr-only">{AREA_SHORT[area]}</span>
        </div>
        <nav className="flex w-full flex-col items-center gap-1 lowh:gap-0" aria-label="เมนูหลัก">
          {items.map((i) => {
            const on = i.active(path);
            return (
              <Link key={i.label} href={i.href} onClick={(e) => billsHere(e, i.label)} aria-current={on ? "page" : undefined} className={`${rail} ${on ? railOn : ""}`}>
                <span className="relative"><span aria-hidden="true" className="grid h-7 w-7 place-items-center">{i.icon}</span>{i.stock && <CountBadge n={lowStock} />}{i.serve && <CountBadge n={serveCount} what="จานรอเสิร์ฟ" />}</span>
                <span className="text-center short:max-lg:sr-only">{i.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto w-full border-t border-line pt-2">
          <AccountMenu name={me} roleLabel={owner ? "เจ้าของ" : "พนักงาน"} otherArea={otherArea} placement="rail" />
        </div>
      </aside>

      <div className="min-w-0">
        {topTitle && <TopBar title={topTitle} me={me} />}
        <div id="main" tabIndex={-1} className="min-w-0 pb-[calc(var(--nav-h)+1rem)] outline-none lg:pb-0 short:pb-0">{children}</div>
      </div>

      {/* phone bottom bar: top-level screens only (six for an owner of the shop, with stock) */}
      <nav className="no-print safe-b fixed inset-x-0 bottom-0 z-40 box-border flex h-[var(--nav-h)] gap-1 overflow-hidden border-t border-line bg-rail px-2 pt-1.5 lg:hidden short:hidden" aria-label="เมนูหลัก">
        {items.filter((i) => i.phone !== false).map((i) => {
          const on = i.active(path);
          return (
            <Link key={i.label} href={i.href} onClick={(e) => billsHere(e, i.label)} aria-current={on ? "page" : undefined}
              className={`relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-2xl text-xs ${on ? "font-bold text-ink" : "font-medium text-ink-soft"}`}>
              {on && <span aria-hidden="true" className="absolute left-1/2 top-0 h-[3px] w-8 -translate-x-1/2 rounded-b-full bg-ink" />}
              <span className="relative"><span aria-hidden="true">{i.icon}</span>{i.stock && <CountBadge n={lowStock} />}{i.serve && <CountBadge n={serveCount} what="จานรอเสิร์ฟ" />}</span>
              {i.label}
            </Link>
          );
        })}
        <AccountMenu name={me} roleLabel={owner ? "เจ้าของ" : "พนักงาน"} otherArea={otherArea} placement="tab" on={items.some((i) => i.phone === false && i.active(path))} links={items.filter((i) => i.phone === false).map((i) => ({ href: i.href, label: i.label, icon: i.icon, stock: i.stock ? lowStock : 0 }))} />
      </nav>
    </div>
  );
}
