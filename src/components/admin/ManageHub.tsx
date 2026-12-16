import Link from "next/link";
import { logoutAction } from "@/app/login/actions";
import { PageHeader } from "@/components/PageHeader";
import { IconArrowRight, IconBox, IconGear, IconLogout, IconMenu, IconQr, IconSliders, IconTent } from "@/components/icons";
import { ThemeButton } from "@/components/ThemeButton";

const GROUPS = {
  shop: {
    title: "จัดการร้านอาหาร",
    hint: "เมนู โต๊ะ และสต็อกของหน้าร้าน",
    links: [
      { href: "/shop/menu", label: "เมนูและหมวดหมู่", hint: "เพิ่มเมนู แก้ราคา เปิด/ปิดขาย", icon: <IconMenu /> },
      { href: "/shop/tables", label: "โต๊ะและ QR", hint: "เพิ่มโต๊ะ พิมพ์ QR ให้ลูกค้าสแกนสั่งเอง", icon: <IconQr /> },
      { href: "/shop/stock", label: "สต็อก", hint: "เติมของ นับของ ดูประวัติ", icon: <IconBox /> },
    ],
  },
  event: {
    title: "จัดการออกบูธ",
    hint: "บูธ เมนูของแต่ละบูธ และสต็อก",
    links: [
      { href: "/event/booths", label: "บูธ", hint: "สร้างบูธ ตั้งตัวอักษรหน้าเลขคิว", icon: <IconTent /> },
      { href: "/event/menu", label: "เมนูของบูธ", hint: "เมนูและราคาแยกตามบูธ", icon: <IconMenu /> },
      { href: "/event/stock", label: "สต็อก", hint: "นับของที่ตัดสต็อก (เช่น เบียร์)", icon: <IconBox /> },
    ],
  },
} as const;

export function ManageHub({ area, lowStock = 0 }: { area: "shop" | "event"; lowStock?: number }) {
  const g = GROUPS[area];
  return (
    <main className="mx-auto max-w-4xl px-4 py-6 md:px-6">
      <PageHeader title={g.title} hint={g.hint} icon={<IconSliders />} />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {g.links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="card group flex h-full min-h-36 flex-col gap-3 p-5 transition-colors duration-150 hover:border-brand">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-brand-wash text-brand" aria-hidden="true">{l.icon}</span>
              <span className="display block text-lg font-semibold">{l.label}</span>
              <span className="block text-sm text-ink-faint">{l.hint}</span>
              {l.href.endsWith("/stock") && lowStock > 0 && (
                <span className="num w-fit rounded-full bg-chili-wash px-2.5 py-0.5 text-xs font-semibold text-chili-deep">ใกล้หมด/หมด {lowStock} รายการ</span>
              )}
              <IconArrowRight className="mt-auto text-ink-faint transition-transform group-hover:translate-x-1 group-hover:text-brand" width={20} height={20} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>

      <h2 className="mb-3 mt-10 text-lg font-semibold">ทั้งระบบ</h2>
      <div className="card flex flex-wrap items-center gap-3 p-4">
        <Link href="/settings" className="btn"><IconGear width={20} height={20} aria-hidden="true" /> ตั้งค่าร้าน (ค่าบริการ · พร้อมเพย์)</Link>
        <ThemeButton className="btn" />
        <form action={logoutAction} className="ml-auto"><button className="btn"><IconLogout width={20} height={20} aria-hidden="true" /> ออกจากระบบ</button></form>
      </div>
    </main>
  );
}
