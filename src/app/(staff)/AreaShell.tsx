"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconBag, IconBoard, IconChart, IconGear, IconPot, IconReceipt, IconSwap, IconTent } from "@/components/icons";
import { useLastBooth } from "@/lib/lastBooth";
import type { Role } from "@/lib/auth";
import { AccountMenu } from "./AccountMenu";

export type Area = "shop" | "event";
type Item = { href: string; label: string; icon: React.ReactNode; owner?: boolean; active: (p: string) => boolean };

/** Every management screen of either side keeps "จัดการ" lit. */
const MANAGE = /^\/(shop|event)\/(manage|menu|stock|tables|booths|settings)(\/|$)/;
const AREA_NAME = { shop: "ร้านอาหาร", event: "ออกบูธ" } as const;

/** Same order on both sides: sell, (what is going on now), reports, manage. */
function navFor(area: Area, boothHref: string): Item[] {
  if (area === "shop") {
    return [
      { href: "/shop", label: "ขาย", icon: <IconBag />, active: (p) => p === "/shop" },
      { href: "/shop/bills", label: "บิล/โต๊ะ", icon: <IconBoard />, active: (p) => p.startsWith("/shop/bills") },
      { href: "/shop/kitchen", label: "ครัว", icon: <IconPot />, active: (p) => p.startsWith("/shop/kitchen") },
      { href: "/shop/reports", label: "รายงาน", icon: <IconChart />, owner: true, active: (p) => p.startsWith("/shop/reports") },
      { href: "/shop/manage", label: "จัดการ", icon: <IconGear />, owner: true, active: (p) => MANAGE.test(p) },
    ];
  }
  return [
    { href: "/event", label: "ขาย", icon: <IconBag />, active: (p) => p === "/event" || (/^\/event\/[^/]+$/.test(p) && !/^\/event\/(reports|manage|menu|stock|booths|settings)$/.test(p)) },
    { href: boothHref, label: "สรุป", icon: <IconReceipt />, active: (p) => /^\/event\/[^/]+\/summary/.test(p) },
    { href: "/event/reports", label: "รายงาน", icon: <IconChart />, owner: true, active: (p) => p.startsWith("/event/reports") },
    { href: "/event/manage", label: "จัดการ", icon: <IconGear />, owner: true, active: (p) => MANAGE.test(p) },
  ];
}

/* A rail entry: the icon sits in a rounded square that fills with the brand colour when it is the current screen. */
const rail = "group flex w-full flex-col items-center justify-center gap-0.5 rounded-2xl py-1 lowh:min-h-11 lowh:py-0 text-[0.75rem] font-medium text-ink-soft transition-colors hover:text-ink 2xl:flex-row 2xl:justify-start 2xl:gap-3 2xl:px-2 2xl:text-[0.9375rem]";
const chip = "grid h-11 w-11 lowh:h-9 place-items-center rounded-2xl transition-colors group-hover:bg-paper-deep";

/** Placeholder names that tell nobody anything: the rail leaves the line out instead of showing them. */
const isPlaceholderName = (n: string) => ["", "shop name", "ร้านของฉัน"].includes(n.trim().toLowerCase());

export function AreaShell({ area, role, shopName, userName, switchable = false, children }: { area: Area; role: Role; shopName: string; userName?: string | null; switchable?: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const showShopName = !isPlaceholderName(shopName);
  const owner = role === "OWNER";
  // "สรุป" opens the booth this device sold at last; with none remembered it goes to the booth picker.
  const last = useLastBooth();
  const boothHref = last ? `/event/${last.id}/summary` : "/event";

  const items = navFor(area, boothHref).filter((i) => owner || !i.owner);
  const badge = area === "event" ? <IconTent width={24} height={24} /> : <IconPot width={24} height={24} />;
  const other = area === "shop" ? "event" : "shop";
  const otherArea = switchable ? { href: `/${other}`, label: `สลับไป${AREA_NAME[other]}` } : null;
  const me = userName || (owner ? "เจ้าของ" : "พนักงาน");

  return (
    <div data-area={area} className="min-h-dvh short:grid short:max-lg:grid-cols-[4rem_1fr] lg:grid lg:max-2xl:grid-cols-[5.5rem_1fr] 2xl:grid 2xl:grid-cols-[15rem_1fr] print:block">
      <a href="#main" className="skip-link no-print">ข้ามไปเนื้อหา</a>

      {/* tablet / desktop rail */}
      <aside className="no-print sticky top-0 z-30 hidden h-dvh flex-col items-center overflow-y-auto border-r border-line bg-rail px-2 py-4 text-ink lg:flex lowh:py-2 short:flex short:px-1 short:py-2" aria-label={`${shopName} · ${AREA_NAME[area]}`}>
        <div className="mb-3 flex w-full flex-col items-center gap-1 text-center lowh:mb-2 short:mb-2 2xl:flex-row 2xl:gap-3 2xl:px-2 2xl:text-left">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-sun text-onsun lowh:h-10 lowh:w-10" aria-hidden="true">{badge}</span>
          <span className="whitespace-nowrap text-[0.75rem] font-semibold leading-tight short:max-lg:sr-only 2xl:text-base"><span className="block whitespace-nowrap">{AREA_NAME[area]}</span>{showShopName && <span className="hidden truncate text-xs font-normal text-ink-faint 2xl:block">{shopName}</span>}</span>
        </div>
        {otherArea && (
          <Link href={otherArea.href} className="mb-3 flex min-h-11 lowh:mb-2 short:max-lg:hidden w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-line px-1 text-[0.6875rem] font-medium text-ink-soft hover:border-brand hover:text-ink 2xl:text-sm" aria-label={otherArea.label}>
            <IconSwap width={16} height={16} aria-hidden="true" className="max-2xl:hidden" /><span className="2xl:hidden">{AREA_NAME[other]}</span><span className="hidden 2xl:inline">{otherArea.label}</span>
          </Link>
        )}
        <nav className="flex w-full flex-col items-center gap-1 lowh:gap-0" aria-label="เมนูหลัก">
          {items.map((i) => {
            const on = i.active(path);
            return (
              <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={`${rail} ${on ? "!text-ink font-semibold 2xl:bg-brand-wash" : ""}`}>
                <span aria-hidden="true" className={`${chip} ${on ? "!bg-brand text-onbrand" : ""}`}>{i.icon}</span>
                <span className="text-center short:max-lg:sr-only 2xl:text-left">{i.label}</span>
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

      {/* phone bottom bar: top-level screens only, never more than five */}
      <nav className="no-print safe-b fixed inset-x-0 bottom-0 z-40 box-border flex h-[var(--nav-h)] gap-1 overflow-hidden border-t border-line bg-rail px-2 pt-1.5 lg:hidden short:hidden" aria-label="เมนูหลัก">
        {items.map((i) => {
          const on = i.active(path);
          return (
            <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined}
              className={`flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-2xl text-xs font-medium ${on ? "bg-brand-wash font-semibold text-brand-deep" : "text-ink-soft"}`}>
              <span aria-hidden="true">{i.icon}</span>
              {i.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
