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
    <div className="min-h-dvh md:grid md:grid-cols-[5.25rem_1fr] print:block">
      {/* tablet / desktop rail: dark, icon over label */}
      <aside className="no-print sticky top-0 hidden h-dvh flex-col items-center gap-1 overflow-y-auto border-r-2 border-bd bg-rail px-1.5 py-4 text-ink md:flex" aria-label={`${shopName} · ${owner ? "เจ้าของ" : "พนักงาน"}`}>
        <svg viewBox="0 0 40 40" className="mb-3 h-11 w-11 shrink-0" role="img" aria-label={shopName}>
          <title>{shopName}</title>
          <rect width="40" height="40" rx="12" fill="var(--color-booth)" /><path d="M11 29c0-10 7-16 19-17-1 11-8 17-19 17z" fill="#fff" /><path d="M11 29c5-7 10-10 15-13" stroke="var(--color-booth)" strokeWidth="2" fill="none" />
        </svg>
        <nav className="flex w-full flex-1 flex-col items-center gap-1" aria-label="เมนูหลัก">
          {rail.map((i) => (
            <div key={i.href} className="w-full">
              <Link
                href={i.href}
                aria-current={on(i) ? "page" : undefined}
                className={`flex w-full flex-col items-center gap-1 min-h-[3.75rem] justify-center rounded-xl py-2 text-[11px] font-semibold leading-tight ${on(i) ? "bg-booth" : "hover:bg-paper"}`}
              >
                {i.icon}
                <span className="text-center">{i.label}</span>
              </Link>
            </div>
          ))}
        </nav>
        <ThemeButton className="flex w-full flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-semibold hover:bg-paper" />
        <form action={logoutAction} className="w-full">
          <button className="flex w-full flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-semibold hover:bg-paper">
            <IconLogout /> ออก
          </button>
        </form>
      </aside>

      <div className="min-w-0 pb-24 md:pb-0">{children}</div>

      {/* phone bottom bar */}
      <nav className="no-print safe-b fixed inset-x-0 bottom-0 z-40 flex gap-0.5 border-t-2 border-bd bg-rail px-1.5 pt-1.5 md:hidden" aria-label="เมนูหลัก">
        {bar.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            aria-current={barOn(i) ? "page" : undefined}
            className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl font-display text-[.72rem] font-semibold ${barOn(i) ? "bg-booth" : "text-ink"}`}
          >
            {i.icon}
            {i.label}
          </Link>
        ))}
        {!owner && (
          <form action={logoutAction} className="flex flex-1">
            <button className="flex flex-1 flex-col items-center justify-center gap-0.5 pt-2 font-display text-[.72rem] text-ink-faint">
              <IconLogout /> ออก
            </button>
          </form>
        )}
      </nav>
    </div>
  );
}
