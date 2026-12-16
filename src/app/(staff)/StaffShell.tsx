"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/app/login/actions";
import { IconBag, IconBoard, IconBox, IconChart, IconGear, IconLogout, IconMenu, IconPot, IconTable } from "@/components/icons";
import { ThemeButton } from "@/components/ThemeButton";
import type { Role } from "@/lib/auth";

type Item = { href: string; label: string; icon: React.ReactNode; owner?: boolean; match?: string };

const MAIN: Item[] = [
  { href: "/pos", label: "หน้าขาย", icon: <IconBoard /> },
  { href: "/booth", label: "บูธ", icon: <IconBag /> },
  { href: "/kitchen", label: "ครัว", icon: <IconPot /> },
  { href: "/reports", label: "รายงาน", icon: <IconChart />, owner: true },
];
const MANAGE: Item[] = [
  { href: "/admin/menu", label: "เมนู", icon: <IconMenu />, owner: true },
  { href: "/admin/tables", label: "โต๊ะ / QR", icon: <IconTable />, owner: true },
  { href: "/admin/stock", label: "สต็อก", icon: <IconBox />, owner: true },
  { href: "/admin/settings", label: "ตั้งค่าร้าน", icon: <IconGear />, owner: true },
];

export function StaffShell({ role, shopName, children }: { role: Role; shopName: string; children: React.ReactNode }) {
  const path = usePathname();
  const owner = role === "OWNER";
  const on = (i: Item) => path === i.href || path.startsWith(i.href + "/");

  const rail = [...MAIN, ...MANAGE].filter((i) => owner || !i.owner);
  // Phone bottom bar: the floor first; management lives behind one "จัดการ" tab.
  const bar: Item[] = [
    ...MAIN.filter((i) => owner || !i.owner),
    ...(owner ? [{ href: "/admin", label: "จัดการ", icon: <IconGear /> }] : []),
  ];
  const barOn = (i: Item) => (i.href === "/admin" ? path.startsWith("/admin") : on(i));

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[5rem_1fr] print:block">
      {/* tablet / desktop rail: dark, icon over label */}
      <aside className="no-print sticky top-0 hidden h-dvh flex-col items-center gap-1 overflow-y-auto bg-rail px-1.5 py-4 text-[#9fb0a5] md:flex" aria-label={`${shopName} · ${owner ? "เจ้าของ" : "พนักงาน"}`}>
        <svg viewBox="0 0 40 40" className="mb-3 h-11 w-11 shrink-0" role="img" aria-label={shopName}>
          <title>{shopName}</title>
          <rect width="40" height="40" rx="12" fill="#fff" /><path d="M11 29c0-10 7-16 19-17-1 11-8 17-19 17z" fill="#14513a" /><path d="M11 29c5-7 10-10 15-13" stroke="#fff" strokeWidth="2" fill="none" />
        </svg>
        <nav className="flex w-full flex-1 flex-col items-center gap-1" aria-label="เมนูหลัก">
          {rail.map((i) => (
            <div key={i.href} className="w-full">
              {owner && i.href === "/admin/menu" && <hr className="my-2 border-0 border-t border-white/15" />}
              <Link
                href={i.href}
                aria-current={on(i) ? "page" : undefined}
                className={`flex w-full flex-col items-center gap-1 rounded-[14px] py-2.5 text-[11px] leading-tight ${on(i) ? "bg-slip text-ink" : "hover:text-white"}`}
              >
                {i.icon}
                <span className="text-center">{i.label}</span>
              </Link>
            </div>
          ))}
        </nav>
        <ThemeButton className="flex w-full flex-col items-center gap-1 rounded-[14px] py-2.5 text-[11px] hover:text-white" />
        <form action={logoutAction} className="w-full">
          <button className="flex w-full flex-col items-center gap-1 rounded-[14px] py-2.5 text-[11px] hover:text-white">
            <IconLogout /> ออก
          </button>
        </form>
      </aside>

      <div className="min-w-0 pb-24 md:pb-0">{children}</div>

      {/* phone bottom bar */}
      <nav className="no-print safe-b fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-slip md:hidden" aria-label="เมนูหลัก">
        {bar.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            aria-current={barOn(i) ? "page" : undefined}
            className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 pt-2 font-display text-[.72rem] ${barOn(i) ? "text-brand" : "text-ink-faint"}`}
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
