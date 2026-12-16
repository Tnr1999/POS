import type { Metadata } from "next";
import Link from "next/link";
import { logoutAction } from "@/app/login/actions";
import { IconBox, IconGear, IconLogout, IconMenu, IconTable } from "@/components/icons";
import { requireRole } from "@/server/session";

export const metadata: Metadata = { title: "จัดการร้าน" };

const LINKS = [
  { href: "/admin/menu", label: "เมนูและหมวดหมู่", hint: "เพิ่ม แก้ราคา เปิด/ปิดขาย", icon: <IconMenu /> },
  { href: "/admin/booths", label: "บูธ", hint: "สร้างบูธ ตั้งตัวอักษรหน้าเลขคิว", icon: <IconTable /> },
  { href: "/admin/tables", label: "โต๊ะและ QR", hint: "เพิ่มโต๊ะ พิมพ์ QR ให้ลูกค้าสแกน", icon: <IconTable /> },
  { href: "/admin/stock", label: "สต็อก", hint: "เติมของ นับของ ดูประวัติ", icon: <IconBox /> },
  { href: "/admin/settings", label: "ตั้งค่าร้าน", hint: "ชื่อร้าน VAT ค่าบริการ พร้อมเพย์", icon: <IconGear /> },
];

export default async function AdminHub() {
  await requireRole("OWNER");
  return (
    <main className="mx-auto max-w-2xl px-4 py-6 md:px-6">
      <h1 className="text-2xl md:text-3xl">จัดการร้าน</h1>
      <ul className="mt-5 divide-y divide-line border-y border-line">
        {LINKS.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="flex min-h-16 items-center gap-4 px-1 py-3 hover:bg-paper-deep/60">
              {l.icon}
              <span>
                <span className="display block text-lg">{l.label}</span>
                <span className="block text-sm text-ink-faint">{l.hint}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <form action={logoutAction} className="mt-6">
        <button className="btn"><IconLogout width={20} height={20} /> ออกจากระบบ</button>
      </form>
    </main>
  );
}
