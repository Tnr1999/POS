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
    <main className="mx-auto max-w-4xl px-4 py-6 md:px-6">
      <h1 className="text-2xl md:text-3xl">จัดการร้าน</h1>
      <p className="mt-1 text-ink-soft">ตั้งค่าทุกอย่างของร้านและบูธ</p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {LINKS.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="card card-lift flex h-full min-h-32 flex-col gap-3 p-5 transition hover:-translate-y-0.5 active:translate-x-1 active:translate-y-1 active:shadow-none">
              <span className="bg-booth grid h-12 w-12 place-items-center rounded-xl border-2 border-bd" aria-hidden="true">{l.icon}</span>
              <span>
                <span className="display block text-xl font-semibold">{l.label}</span>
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
