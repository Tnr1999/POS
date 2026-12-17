"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = {
  shop: [
    { href: "/shop/menu", label: "เมนู" },
    { href: "/shop/tables", label: "โต๊ะและ QR" },
    { href: "/shop/settings", label: "ตั้งค่า" },
  ],
  event: [
    { href: "/event/menu", label: "เมนูบูธ" },
    { href: "/event/booths", label: "บูธ" },
    { href: "/event/settings", label: "ตั้งค่า" },
  ],
} as const;

/** The same strip on every "จัดการ" screen: there is no hub page, the first tab is the landing page. */
export function ManageTabs({ area }: { area: "shop" | "event" }) {
  const path = usePathname();
  // Stock has its own button on the rail / phone bar now, so it does not carry the management tabs.
  if (/^\/(shop|event)\/stock(\/|$)/.test(path)) return null;
  return (
    <nav className="no-print border-b border-line bg-paper px-4 pt-4 md:px-8" aria-label="จัดการ">
      <ul className="hscroll mx-auto flex max-w-7xl gap-1 2xl:mx-0 2xl:max-w-none overflow-x-auto">
        {TABS[area].map((t) => {
          const on = path === t.href || path.startsWith(t.href + "/");
          return (
            <li key={t.href} className="shrink-0">
              <Link
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={`flex min-h-11 items-center gap-2 border-b-2 px-4 font-medium ${on ? "border-brand font-semibold text-ink" : "border-transparent text-ink-soft hover:text-ink"}`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
