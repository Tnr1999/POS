"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/app/login/actions";
import { IconBag, IconBoard, IconBox, IconChart, IconGear, IconLogout, IconMenu, IconPot, IconTable } from "@/components/icons";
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
    <div className="min-h-dvh md:grid md:grid-cols-[13.5rem_1fr] print:block">
      {/* tablet / desktop rail */}
      <aside className="no-print sticky top-0 hidden h-dvh flex-col border-r border-line bg-paper-deep/60 px-3 py-5 md:flex">
        <div className="px-2">
          <p className="display text-xl leading-tight">{shopName}</p>
          <p className="mt-1 text-xs font-bold text-ink-faint">{owner ? "เจ้าของ" : "พนักงาน"}</p>
        </div>
        <nav className="mt-6 flex flex-1 flex-col gap-1" aria-label="เมนูหลัก">
          {rail.map((i) => (
            <div key={i.href}>
              {owner && i.href === "/admin/menu" && <hr className="rule-dash my-3" />}
              <Link
                href={i.href}
                aria-current={on(i) ? "page" : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-md px-3 font-display text-[.95rem] ${on(i) ? "bg-ink text-paper" : "text-ink-soft hover:bg-paper-deep"}`}
              >
                {i.icon}
                {i.label}
              </Link>
            </div>
          ))}
        </nav>
        <form action={logoutAction}>
          <button className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 font-display text-[.95rem] text-ink-soft hover:bg-paper-deep">
            <IconLogout /> ออกจากระบบ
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
            className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 pt-2 font-display text-[.72rem] ${barOn(i) ? "text-chili" : "text-ink-faint"}`}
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
