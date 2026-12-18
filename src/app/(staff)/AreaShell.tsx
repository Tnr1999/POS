"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { IconBag, IconBoard, IconChart, IconGear, IconBox, IconPot, IconReceipt, IconTent } from "@/components/icons";
import { useLastBooth } from "@/lib/lastBooth";
import type { Role } from "@/lib/auth";
import { AccountMenu } from "./AccountMenu";

export type Area = "shop" | "event";
type Item = { href: string; label: string; icon: React.ReactNode; owner?: boolean; /** wears the red low-stock count */ stock?: boolean; /** wears the red count of dishes waiting to be carried out */ serve?: boolean; active: (p: string) => boolean };

/** Every management screen of either side keeps "จัดการ" lit. */
const MANAGE = /^\/(shop|event)\/(manage|menu|tables|booths|settings)(\/|$)/;
const AREA_NAME = { shop: "ร้านอาหาร", event: "ออกบูธ" } as const;

/** Same order on both sides: sell, (what is going on now), reports, manage. */
function navFor(area: Area, boothHref: string): Item[] {
  if (area === "shop") {
    return [
      { href: "/shop", label: "โต๊ะ", icon: <IconBoard />, serve: true, active: (p) => p === "/shop" || p.startsWith("/shop/bills") },
      { href: "/shop/kitchen", label: "ครัว", icon: <IconPot />, owner: true, active: (p) => p.startsWith("/shop/kitchen") },
      { href: "/shop/reports", label: "รายงาน", icon: <IconChart />, owner: true, active: (p) => p.startsWith("/shop/reports") },
      { href: "/shop/stock", label: "สต็อก", icon: <IconBox />, owner: true, stock: true, active: (p) => p.startsWith("/shop/stock") },
      { href: "/shop/manage", label: "จัดการ", icon: <IconGear />, owner: true, active: (p) => MANAGE.test(p) },
    ];
  }
  return [
    { href: "/event", label: "ขาย", icon: <IconBag />, active: (p) => p === "/event" || (/^\/event\/[^/]+$/.test(p) && !/^\/event\/(reports|manage|menu|stock|booths|settings)$/.test(p)) },
    { href: boothHref, label: "สรุป", icon: <IconReceipt />, active: (p) => /^\/event\/[^/]+\/summary/.test(p) },
    { href: "/event/reports", label: "รายงาน", icon: <IconChart />, owner: true, active: (p) => p.startsWith("/event/reports") },
    { href: "/event/stock", label: "สต็อก", icon: <IconBox />, owner: true, stock: true, active: (p) => p.startsWith("/event/stock") },
    { href: "/event/manage", label: "จัดการ", icon: <IconGear />, owner: true, active: (p) => MANAGE.test(p) },
  ];
}

/* A rail entry: the icon sits in a rounded square that fills with the brand colour when it is the current screen. */
const rail = "group flex w-full flex-col items-center justify-center gap-0.5 rounded-2xl py-1 lowh:min-h-11 lowh:py-0 text-[0.75rem] font-medium text-ink-soft transition-colors hover:text-ink";
const chip = "grid h-11 w-11 lowh:h-9 place-items-center rounded-2xl transition-colors group-hover:bg-paper-deep";

/** A red count dot on the corner of an icon, like an app-icon notification badge; nothing is drawn for 0. */
function CountBadge({ n, what = "เมนูใกล้หมดหรือหมด" }: { n: number; what?: string }) {
  if (n <= 0) return null;
  return <span className="num absolute -right-1.5 -top-1.5 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-[#d32f2f] px-1 text-[0.6875rem] font-bold leading-none text-white ring-2 ring-rail"><span aria-hidden="true">{n > 99 ? "99+" : n}</span><span className="sr-only">{what} {n} รายการ</span></span>;
}

/** Dishes waiting to be carried out (shop only), refreshed every few seconds while the tab is visible. */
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
    const id = setInterval(tick, 6000);
    const vis = () => void tick();
    document.addEventListener("visibilitychange", vis);
    return () => { stop = true; clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, [on]);
  return n;
}

/** Placeholder names that tell nobody anything: the rail leaves the line out instead of showing them. */
const isPlaceholderName = (n: string) => ["", "shop name", "ร้านของฉัน"].includes(n.trim().toLowerCase());

export function AreaShell({ area, role, shopName, userName, switchable = false, lowStock = 0, kitchenOnly = false, children }: { area: Area; role: Role; shopName: string; userName?: string | null; switchable?: boolean; lowStock?: number; /** the kitchen role: one screen, the queue */ kitchenOnly?: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const serveCount = useServeCount(area === "shop" && !kitchenOnly);
  const showShopName = !isPlaceholderName(shopName);
  const owner = role === "OWNER";
  // "สรุป" opens the booth this device sold at last; with none remembered it goes to the booth picker.
  const last = useLastBooth();
  const boothHref = last ? `/event/${last.id}/summary` : "/event";

  const items: Item[] = kitchenOnly
    ? [{ href: "/shop/kitchen", label: "คิวครัว", icon: <IconPot />, active: (p) => p.startsWith("/shop/kitchen") }]
    : navFor(area, boothHref).filter((i) => owner || !i.owner);
  const badge = area === "event" ? <IconTent width={24} height={24} /> : <IconPot width={24} height={24} />;
  const other = area === "shop" ? "event" : "shop";
  const otherArea = switchable ? { href: `/${other}`, label: `สลับไป${AREA_NAME[other]}` } : null;
  const me = userName || (owner ? "เจ้าของ" : "พนักงาน");

  return (
    <div data-area={area} className="min-h-dvh short:grid short:max-lg:grid-cols-[4rem_1fr] lg:grid lg:grid-cols-[5.25rem_1fr] min-[1700px]:grid-cols-[5.5rem_1fr] print:block">
      <a href="#main" className="skip-link no-print">ข้ามไปเนื้อหา</a>

      {/* tablet / desktop rail */}
      <aside className="no-print sticky top-0 z-30 hidden h-dvh flex-col items-center overflow-y-auto border-r border-line bg-rail px-2 py-4 text-ink lg:flex lowh:py-2 short:flex short:px-1 short:py-2" aria-label={`${shopName} · ${AREA_NAME[area]}`}>
        <div className="mb-3 flex w-full flex-col items-center gap-1 text-center lowh:mb-2 short:mb-2 short:max-lg:hidden">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-sun text-onsun lowh:h-10 lowh:w-10" aria-hidden="true">{badge}</span>
          <span className="whitespace-nowrap text-[0.75rem] font-semibold leading-[1.45] short:max-lg:sr-only"><span className="block whitespace-nowrap">{AREA_NAME[area]}</span>{showShopName && <span className="hidden truncate text-xs font-normal text-ink-faint">{shopName}</span>}</span>
        </div>
        {otherArea && (
          <Link href={otherArea.href} className="mb-3 flex min-h-11 lowh:mb-2 short:max-lg:hidden w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-line px-1 text-[0.6875rem] font-medium text-ink-soft hover:border-brand hover:text-ink" aria-label={otherArea.label}>
            <span>{AREA_NAME[other]}</span>
          </Link>
        )}
        <nav className="flex w-full flex-col items-center gap-1 lowh:gap-0" aria-label="เมนูหลัก">
          {items.map((i) => {
            const on = i.active(path);
            return (
              <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={`${rail} ${on ? "!text-ink font-semibold" : ""}`}>
                <span className="relative"><span aria-hidden="true" className={`${chip} ${on ? "!bg-brand text-onbrand" : ""}`}>{i.icon}</span>{i.stock && <CountBadge n={lowStock} />}{i.serve && <CountBadge n={serveCount} what="จานรอเสิร์ฟ" />}</span>
                <span className="text-center short:max-lg:sr-only">{i.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto w-full border-t border-line pt-2">
          <AccountMenu name={me} roleLabel={owner ? "เจ้าของ" : "พนักงาน"} otherArea={otherArea} placement="rail" />
        </div>
      </aside>

      {/* phone top bar: where you are + the account menu */}
      <div className="no-print flex items-center justify-between gap-2 px-4 pt-3 lg:hidden short:hidden">
        <span className="flex items-center gap-2 text-sm font-semibold text-ink-soft"><span className="grid h-8 w-8 place-items-center rounded-xl bg-sun text-onsun" aria-hidden="true">{area === "event" ? <IconTent width={18} height={18} /> : <IconPot width={18} height={18} />}</span>{AREA_NAME[area]}</span>
        <AccountMenu name={me} roleLabel={owner ? "เจ้าของ" : "พนักงาน"} otherArea={otherArea} placement="top" />
      </div>

      <div id="main" tabIndex={-1} className="min-w-0 pb-[calc(var(--nav-h)+1rem)] outline-none lg:pb-0 short:pb-0">{children}</div>

      {/* phone bottom bar: top-level screens only (six for an owner of the shop, with stock) */}
      <nav className="no-print safe-b fixed inset-x-0 bottom-0 z-40 box-border flex h-[var(--nav-h)] gap-1 overflow-hidden border-t border-line bg-rail px-2 pt-1.5 lg:hidden short:hidden" aria-label="เมนูหลัก">
        {items.map((i) => {
          const on = i.active(path);
          return (
            <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined}
              className={`flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-2xl text-xs font-medium ${on ? "bg-brand-wash font-semibold text-brand-deep" : "text-ink-soft"}`}>
              <span className="relative"><span aria-hidden="true">{i.icon}</span>{i.stock && <CountBadge n={lowStock} />}{i.serve && <CountBadge n={serveCount} what="จานรอเสิร์ฟ" />}</span>
              {i.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
