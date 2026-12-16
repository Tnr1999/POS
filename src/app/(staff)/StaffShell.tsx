"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/app/login/actions";
import { IconBag, IconBoard, IconChart, IconGear, IconLogout, IconPot } from "@/components/icons";
import { ThemeButton } from "@/components/ThemeButton";
import type { Role } from "@/lib/auth";

type Item = { href: string; label: string; icon: React.ReactNode; owner?: boolean; match?: string };

const MAIN: Item[] = [
  { href: "/pos", label: "หน้าขาย", icon: <IconBoard /> },
  { href: "/booth", label: "บูธ", icon: <IconBag /> },
  { href: "/kitchen", label: "ครัว", icon: <IconPot /> },
  { href: "/reports", label: "รายงาน", icon: <IconChart />, owner: true },
  { href: "/admin", label: "จัดการ", icon: <IconGear />, owner: true },
];

export function StaffShell({ role, shopName, children }: { role: Role; shopName: string; children: React.ReactNode }) {
  const path = usePathname();
  const owner = role === "OWNER";
  const on = (i: Item) => path === i.href || path.startsWith(i.href + "/");

  // Management lives behind one "จัดการ" hub, the same on the rail and the phone bar.
  const rail = MAIN.filter((i) => owner || !i.owner);
  const bar = rail;
  const barOn = on;

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[5.5rem_1fr] print:block">
      <a href="#main" className="skip-link no-print">ข้ามไปเนื้อหา</a>
      {/* tablet / desktop rail: icon over label, the current page is a dark pill */}
      <aside className="no-print sticky top-0 hidden h-dvh flex-col items-center gap-1 overflow-y-auto border-r border-line bg-rail px-2 py-4 text-ink md:flex" aria-label={`${shopName} · ${owner ? "เจ้าของ" : "พนักงาน"}`}>
        <svg viewBox="0 0 40 40" className="mb-4 h-11 w-11 shrink-0" role="img" aria-label={shopName}>
          <title>{shopName}</title>
          <rect width="40" height="40" rx="12" fill="var(--color-booth)" /><path d="M11 29c0-10 7-16 19-17-1 11-8 17-19 17z" fill="#fff" /><path d="M11 29c5-7 10-10 15-13" stroke="var(--color-booth)" strokeWidth="2" fill="none" />
        </svg>
        <nav className="flex w-full flex-1 flex-col items-center gap-1.5" aria-label="เมนูหลัก">
          {rail.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              aria-current={on(i) ? "page" : undefined}
              className={`flex min-h-16 w-full flex-col items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium leading-tight transition-colors ${on(i) ? "bg-ink font-semibold text-paper" : "text-ink-soft hover:bg-paper-deep hover:text-ink"}`}
            >
              <span aria-hidden="true">{i.icon}</span>
              <span className="text-center">{i.label}</span>
            </Link>
          ))}
        </nav>
        <div className="flex w-full flex-col gap-1 border-t border-line pt-3">
          <ThemeButton className="flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium text-ink-soft hover:bg-paper-deep" />
          <form action={logoutAction} className="w-full">
            <button className="flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-xl py-2 text-xs font-medium text-ink-soft hover:bg-chili-wash hover:text-chili-deep">
              <IconLogout aria-hidden="true" /> ออกจากระบบ
            </button>
          </form>
        </div>
      </aside>

      <div id="main" tabIndex={-1} className="min-w-0 pb-24 outline-none md:pb-0">{children}</div>

      {/* phone bottom bar: top-level screens only, at most five */}
      <nav className="no-print safe-b fixed inset-x-0 bottom-0 z-40 flex gap-1 border-t border-line bg-rail px-2 pt-1.5 md:hidden" aria-label="เมนูหลัก">
        {bar.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            aria-current={barOn(i) ? "page" : undefined}
            className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-medium ${barOn(i) ? "bg-ink font-semibold text-paper" : "text-ink-soft"}`}
          >
            <span aria-hidden="true">{i.icon}</span>
            {i.label}
          </Link>
        ))}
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
