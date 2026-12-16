"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/app/login/actions";
import { IconBag, IconBoard, IconChart, IconGear, IconLogout, IconPot, IconSliders, IconSwap, IconTent } from "@/components/icons";
import { ThemeButton } from "@/components/ThemeButton";
import type { Role } from "@/lib/auth";

export type Area = "shop" | "event" | "neutral";
type Item = { href: string; label: string; icon: React.ReactNode; owner?: boolean; active: (p: string) => boolean };

const MANAGE = /^\/(shop|event)\/(manage|menu|stock|tables|booths)(\/|$)/;
const NAV: Record<Exclude<Area, "neutral">, Item[]> = {
  shop: [
    { href: "/shop", label: "ขาย", icon: <IconBag />, active: (p) => p === "/shop" },
    { href: "/shop/bills", label: "บิล/โต๊ะ", icon: <IconBoard />, active: (p) => p.startsWith("/shop/bills") },
    { href: "/shop/kitchen", label: "ครัว", icon: <IconPot />, active: (p) => p.startsWith("/shop/kitchen") },
    { href: "/shop/reports", label: "รายงาน", icon: <IconChart />, owner: true, active: (p) => p.startsWith("/shop/reports") },
    { href: "/shop/manage", label: "จัดการ", icon: <IconGear />, owner: true, active: (p) => MANAGE.test(p) },
  ],
  event: [
    { href: "/event", label: "ขาย", icon: <IconBag />, active: (p) => p === "/event" || (p.startsWith("/event/") && !/^\/event\/(reports|manage|menu|stock|booths)(\/|$)/.test(p)) },
    { href: "/event/reports", label: "รายงาน", icon: <IconChart />, owner: true, active: (p) => p.startsWith("/event/reports") },
    { href: "/event/manage", label: "จัดการ", icon: <IconGear />, owner: true, active: (p) => MANAGE.test(p) },
  ],
};
const AREA_NAME = { shop: "ร้านอาหาร", event: "ออกบูธ", neutral: "ตั้งค่า" } as const;

const rail = "flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium text-ink-soft transition-colors hover:bg-paper-deep hover:text-ink";

export function AreaShell({ area, role, shopName, switchable = true, children }: { area: Area; role: Role; shopName: string; switchable?: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const owner = role === "OWNER";
  const items = area === "neutral" ? [] : NAV[area].filter((i) => owner || !i.owner);
  const badge = area === "event" ? <IconTent width={24} height={24} /> : <IconPot width={24} height={24} />;

  return (
    <div data-area={area} className="min-h-dvh md:grid md:grid-cols-[5.75rem_1fr] print:block">
      <a href="#main" className="skip-link no-print">ข้ามไปเนื้อหา</a>

      {/* tablet / desktop rail */}
      <aside className="no-print sticky top-0 hidden h-dvh flex-col items-center gap-1 overflow-y-auto border-r border-line bg-rail px-2 py-4 text-ink md:flex" aria-label={`${shopName} · ${AREA_NAME[area]}`}>
        <Link href={switchable ? "/" : `/${area}`} className="mb-3 flex w-full flex-col items-center gap-1.5 rounded-xl py-1 text-center hover:bg-paper-deep" aria-label={switchable ? `${AREA_NAME[area]} · สลับพื้นที่` : AREA_NAME[area]}>
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand text-onbrand">{area === "neutral" ? <IconSliders width={24} height={24} /> : badge}</span>
          <span className="text-[0.8125rem] font-semibold leading-tight">{AREA_NAME[area]}</span>
        </Link>
        <nav className="flex w-full flex-1 flex-col items-center gap-1.5" aria-label="เมนูหลัก">
          {items.map((i) => {
            const on = i.active(path);
            return (
              <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined}
                className={`${rail} min-h-16 ${on ? "!bg-brand !text-onbrand font-semibold hover:!bg-brand-deep" : ""}`}>
                <span aria-hidden="true">{i.icon}</span>
                <span className="text-center">{i.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="flex w-full flex-col gap-1 border-t border-line pt-3">
          {switchable && <Link href="/" className={rail}><IconSwap aria-hidden="true" /> สลับพื้นที่</Link>}
          {owner && area !== "neutral" && <Link href="/settings" className={rail}><IconSliders aria-hidden="true" /> ตั้งค่า</Link>}
          <ThemeButton className={rail} />
          <form action={logoutAction} className="w-full">
            <button className={`${rail} hover:!bg-chili-wash hover:!text-chili-deep`}><IconLogout aria-hidden="true" /> ออกจากระบบ</button>
          </form>
        </div>
      </aside>

      <div id="main" tabIndex={-1} className="min-w-0 pb-24 outline-none md:pb-0">{children}</div>

      {/* phone bottom bar: top-level screens only, never more than five */}
      <nav className="no-print safe-b fixed inset-x-0 bottom-0 z-40 flex gap-1 border-t border-line bg-rail px-2 pt-1.5 md:hidden" aria-label="เมนูหลัก">
        {items.map((i) => {
          const on = i.active(path);
          return (
            <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined}
              className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-medium ${on ? "bg-brand font-semibold text-onbrand" : "text-ink-soft"}`}>
              <span aria-hidden="true">{i.icon}</span>
              {i.label}
            </Link>
          );
        })}
        {switchable && (
          <Link href="/" className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-medium text-ink-soft">
            <IconSwap aria-hidden="true" /> สลับ
          </Link>
        )}
        {!owner && (
          <form action={logoutAction} className="flex flex-1">
            <button className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-medium text-ink-soft">
              <IconLogout aria-hidden="true" /> ออก
            </button>
          </form>
        )}
      </nav>
    </div>
  );
}
