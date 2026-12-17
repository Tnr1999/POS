"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Badge } from "@/components/ui";

const TABS = {
  shop: [
    { href: "/shop/menu", label: "เมนู" },
    { href: "/shop/tables", label: "โต๊ะและ QR" },
    { href: "/shop/stock", label: "สต็อก", stock: true },
    { href: "/shop/settings", label: "ตั้งค่า" },
  ],
  event: [
    { href: "/event/menu", label: "เมนูบูธ" },
    { href: "/event/booths", label: "บูธ" },
    { href: "/event/stock", label: "สต็อก", stock: true },
    { href: "/event/settings", label: "ตั้งค่า" },
  ],
} as const;

/** The same strip on every "จัดการ" screen: there is no hub page, the first tab is the landing page. */
export function ManageTabs({ area, lowStock = 0 }: { area: "shop" | "event"; lowStock?: number }) {
  const path = usePathname();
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
                {"stock" in t && lowStock > 0 && <Badge tone="danger" className="num">{lowStock}</Badge>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
