import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logoutAction } from "@/app/login/actions";
import { IconArrowRight, IconGear, IconLogout, IconPot, IconTent } from "@/components/icons";
import { ThemeButton } from "@/components/ThemeButton";
import { baht } from "@/lib/money";
import { prisma } from "@/server/db";
import { dayStart, todayInShop } from "@/server/reports";
import { currentSession } from "@/server/session";
import { getShop } from "@/server/shop";

export const metadata: Metadata = { title: "เลือกพื้นที่ทำงาน" };
export const dynamic = "force-dynamic";

async function stats() {
  const since = dayStart(todayInShop());
  const paid = (booth: object) => prisma.order.aggregate({ where: { status: "PAID", paidAt: { gte: since }, ...booth }, _sum: { total: true }, _count: true });
  const [shop, event, openTables, booths] = await Promise.all([
    paid({ boothId: null }),
    paid({ boothId: { not: null } }),
    prisma.order.count({ where: { status: "OPEN", boothId: null } }),
    prisma.booth.count({ where: { active: true } }),
  ]);
  return {
    shop: { total: shop._sum.total ?? 0, bills: shop._count, open: openTables },
    event: { total: event._sum.total ?? 0, bills: event._count, booths },
  };
}

export default async function Home() {
  const session = await currentSession();
  if (!session) redirect("/login");
  const role = session.role;
  // Someone allowed into only one side goes straight there.
  if (session.area === "KITCHEN") redirect("/shop/kitchen");
  if (session.area === "SHOP") redirect("/shop");
  if (session.area === "EVENT") redirect("/event");
  const [shop, s] = await Promise.all([getShop(), stats().catch(() => null)]);
  const owner = role === "OWNER";

  return (
    <div className="min-h-dvh">
      <main className="mx-auto flex min-h-dvh max-w-4xl flex-col justify-center px-5 py-10 md:px-8">
        <p className="badge badge-brand self-start">{owner ? "เจ้าของ" : "พนักงาน"}</p>
        <h1 className="mt-4 text-3xl md:text-5xl">{shop.name}</h1>
        <p className="mt-2 text-lg text-ink-soft">วันนี้จะทำงานที่ไหน? เลือกพื้นที่ แล้วค่อยสลับได้ตลอดจากเมนูด้านข้าง</p>

        <ul className="mt-8 grid gap-5 md:grid-cols-2">
          <li>
            <Link href="/shop" className="group flex h-full flex-col gap-4 rounded-3xl border border-line bg-slip p-6 transition-colors hover:border-brand focus-visible:outline-offset-4 md:p-7">
              <span className="grid h-16 w-16 place-items-center rounded-2xl bg-brand text-onbrand" aria-hidden="true"><IconPot width={34} height={34} /></span>
              <span>
                <span className="display block text-3xl">ร้านอาหาร</span>
                <span className="mt-1 block text-ink-soft">สั่งที่โต๊ะ · ครัว · ปิดบิล</span>
              </span>
              {s && (
                <span className="mt-auto grid grid-cols-2 gap-3 border-t border-line pt-4">
                  <span><span className="block text-xs text-ink-faint">ยอดขายวันนี้</span><span className="num display text-2xl text-ok">{baht(s.shop.total)}</span></span>
                  <span><span className="block text-xs text-ink-faint">โต๊ะที่เปิดอยู่</span><span className="num display text-2xl">{s.shop.open}</span></span>
                </span>
              )}
              <span className="flex items-center gap-2 font-semibold text-brand">เข้าร้านอาหาร <IconArrowRight width={20} height={20} className="transition-transform group-hover:translate-x-1" aria-hidden="true" /></span>
            </Link>
          </li>
          <li>
            <Link href="/event" className="group flex h-full flex-col gap-4 rounded-3xl border border-line bg-slip p-6 transition-colors hover:border-brand focus-visible:outline-offset-4 md:p-7">
              <span className="grid h-16 w-16 place-items-center rounded-2xl bg-brand text-onbrand" aria-hidden="true"><IconTent width={34} height={34} /></span>
              <span>
                <span className="display block text-3xl">ออกบูธ</span>
                <span className="mt-1 block text-ink-soft">ขายเร็ว · เลขคิว · แยกบูธ</span>
              </span>
              {s && (
                <span className="mt-auto grid grid-cols-2 gap-3 border-t border-line pt-4">
                  <span><span className="block text-xs text-ink-faint">ยอดขายวันนี้</span><span className="num display text-2xl text-ok">{baht(s.event.total)}</span></span>
                  <span><span className="block text-xs text-ink-faint">บูธที่เปิด</span><span className="num display text-2xl">{s.event.booths}</span></span>
                </span>
              )}
              <span className="flex items-center gap-2 font-semibold text-brand">เข้าออกบูธ <IconArrowRight width={20} height={20} className="transition-transform group-hover:translate-x-1" aria-hidden="true" /></span>
            </Link>
          </li>
        </ul>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          {owner && <Link href="/shop/settings" className="btn"><IconGear width={20} height={20} aria-hidden="true" /> ตั้งค่าร้าน</Link>}
          <ThemeButton className="btn" />
          <form action={logoutAction} className="ml-auto"><button className="btn"><IconLogout width={20} height={20} aria-hidden="true" /> ออกจากระบบ</button></form>
        </div>
      </main>
    </div>
  );
}
