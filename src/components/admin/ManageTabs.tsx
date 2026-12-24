"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = {
  shop: [
    { href: "/shop/menu", label: "เมนู" },
    { href: "/shop/stock", label: "สต็อก" },
    { href: "/shop/tables", label: "โต๊ะและ QR" },
    { href: "/shop/settings", label: "ตั้งค่า" },
  ],
  event: [
    { href: "/event/booths", label: "บูธ" },
    { href: "/event/menu", label: "เมนูบูธ" },
    { href: "/event/stock", label: "สต็อก" },
    { href: "/event/settings", label: "ตั้งค่า" },
  ],
} as const;

/** The same strip on every "จัดการ" screen: there is no hub page, the first tab is the landing page. */
export function ManageTabs({ area }: { area: "shop" | "event" }) {
  const path = usePathname();
  return (
    <nav className="no-print bg-paper px-4 pt-4 md:px-8" aria-label="จัดการ">
      <p className="mb-3 text-2xl font-bold">จัดการ</p>
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 sm:flex-nowrap 2xl:mx-0 2xl:max-w-none">
      <ul className="hscroll flex min-w-0 flex-1 overflow-x-auto max-sm:basis-full">
        <li className="flex shrink-0 gap-1 rounded-[14px] bg-paper-deep p-1">
          {TABS[area].map((t) => {
            const on = path === t.href || path.startsWith(t.href + "/");
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={`flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-[10px] px-4 text-[0.9375rem] transition-colors duration-150 ${on ? "bg-slip font-bold text-ink shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)]" : "font-medium text-ink-soft hover:text-ink"}`}
              >
                {t.label}
              </Link>
            );
          })}
        </li>
      </ul>
      <div id="manage-actions" className="flex shrink-0 items-center gap-2 max-sm:w-full max-sm:justify-end empty:hidden" />
      </div>
    </nav>
  );
}
