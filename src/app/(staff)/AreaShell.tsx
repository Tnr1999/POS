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

/* A rail entry: the icon sits in a rounded square that fills with the brand colour when it is the current screen. */
const rail = "group flex w-full flex-col items-center justify-center gap-0.5 rounded-2xl py-1 text-[0.75rem] font-medium text-ink-soft transition-colors hover:text-ink min-[1200px]:flex-row min-[1200px]:justify-start min-[1200px]:gap-3 min-[1200px]:px-2 min-[1200px]:text-[0.9375rem]";
const chip = "grid h-11 w-11 place-items-center rounded-2xl transition-colors group-hover:bg-paper-deep";

export function AreaShell({ area, role, shopName, switchable = true, children }: { area: Area; role: Role; shopName: string; switchable?: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const owner = role === "OWNER";
  const items = area === "neutral" ? [] : NAV[area].filter((i) => owner || !i.owner);
  const badge = area === "event" ? <IconTent width={24} height={24} /> : <IconPot width={24} height={24} />;

  return (
    <div data-area={area} className="min-h-dvh md:grid md:max-[1199px]:grid-cols-[5.5rem_1fr] min-[1200px]:grid min-[1200px]:grid-cols-[15rem_1fr] print:block">
      <a href="#main" className="skip-link no-print">ข้ามไปเนื้อหา</a>

      {/* tablet / desktop rail */}
      <aside className="no-print sticky top-0 hidden h-dvh flex-col items-center overflow-y-auto border-r border-line bg-rail px-2 py-4 text-ink md:flex" aria-label={`${shopName} · ${AREA_NAME[area]}`}>
        <Link href={switchable ? "/" : `/${area}`} className="mb-3 flex w-full flex-col items-center gap-1 text-center min-[1200px]:flex-row min-[1200px]:gap-3 min-[1200px]:px-2 min-[1200px]:text-left" aria-label={switchable ? `${AREA_NAME[area]} · สลับพื้นที่` : AREA_NAME[area]}>
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-sun text-onsun">{area === "neutral" ? <IconSliders width={26} height={26} /> : badge}</span>
          <span className="text-[0.75rem] font-semibold leading-tight min-[1200px]:text-base"><span className="block">{AREA_NAME[area]}</span><span className="hidden truncate text-xs font-normal text-ink-faint min-[1200px]:block">{shopName}</span></span>
        </Link>
        <nav className="flex w-full flex-col items-center gap-1" aria-label="เมนูหลัก">
          {items.map((i) => {
            const on = i.active(path);
            return (
              <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={`${rail} ${on ? "!text-ink font-semibold min-[1200px]:bg-brand-wash" : ""}`}>
                <span aria-hidden="true" className={`${chip} ${on ? "!bg-brand text-onbrand" : ""}`}>{i.icon}</span>
                <span className="text-center min-[1200px]:text-left">{i.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto flex w-full flex-col gap-0.5 border-t border-line pt-2">
          {switchable && <Link href="/" className={rail}><span aria-hidden="true" className={chip}><IconSwap /></span>สลับพื้นที่</Link>}
          {owner && area !== "neutral" && <Link href="/settings" className={rail}><span aria-hidden="true" className={chip}><IconSliders /></span>ตั้งค่า</Link>}
          <ThemeButton className={rail} iconClassName={chip} />
          <form action={logoutAction} className="w-full">
            <button className={`${rail} hover:!text-chili-deep`}><span aria-hidden="true" className={`${chip} group-hover:!bg-chili-wash`}><IconLogout /></span>ออกจากระบบ</button>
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
              className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-xs font-medium ${on ? "bg-brand-wash font-semibold text-brand" : "text-ink-soft"}`}>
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
