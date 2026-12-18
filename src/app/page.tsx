import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logoutAction } from "@/app/login/actions";
import { IconArrowRight, IconGear, IconLogout, IconPot, IconTent } from "@/components/icons";
import { ThemeButton } from "@/components/ThemeButton";
import { letterOf } from "@/lib/letter";
import { currentSession } from "@/server/session";
import { getShop } from "@/server/shop";

export const metadata: Metadata = { title: "เลือกพื้นที่ทำงาน" };
export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await currentSession();
  if (!session) redirect("/login");
  const role = session.role;
  // Someone allowed into only one side goes straight there.
  if (session.area === "KITCHEN") redirect("/shop/kitchen");
  if (session.area === "SHOP") redirect("/shop");
  if (session.area === "EVENT") redirect("/event");
  const shop = await getShop();
  const owner = role === "OWNER";
  const me = session.name || (owner ? "เจ้าของ" : "พนักงาน");

  const cards = [
    { href: "/shop", title: "ร้าน", sub: `${shop.name} · ขาย บิล ครัว`, icon: <IconPot width={34} height={34} />, tone: "bg-brand-wash text-accent-deep" },
    { href: "/event", title: "บูธ", sub: "ออกงานนอกร้าน · ขายของทำไว้แล้ว", icon: <IconTent width={34} height={34} />, tone: "bg-info-wash text-info" },
  ];

  return (
    <div className="min-h-dvh">
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col px-4 py-5 md:justify-center md:px-8">
        <header className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-paper-deep font-semibold text-ink-soft" aria-hidden="true">{letterOf(me).toUpperCase()}</span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-semibold leading-[1.5]">สวัสดี {me}</h1>
            <p className="text-[0.8125rem] text-ink-faint">วันนี้ทำงานที่ไหน</p>
          </div>
        </header>

        <ul className="mt-5 grid gap-3.5">
          {cards.map((c) => (
            <li key={c.href}>
              <Link href={c.href} className="surface group flex items-center gap-4 !rounded-[20px] p-5 focus-visible:outline-offset-4">
                <span className={`grid h-16 w-16 shrink-0 place-items-center rounded-2xl ${c.tone}`} aria-hidden="true">{c.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xl font-semibold leading-[1.45]">{c.title}</span>
                  <span className="block text-sm text-ink-faint">{c.sub}</span>
                </span>
                <IconArrowRight width={22} height={22} className="shrink-0 text-ink-soft transition-transform group-hover:translate-x-1" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-wrap gap-3 [&>*]:min-w-[9.5rem] [&>*]:flex-1 [&_.btn]:w-full [&_svg]:shrink-0">
          {owner && <Link href="/shop/settings" className="btn"><IconGear width={20} height={20} aria-hidden="true" /> ตั้งค่าร้าน</Link>}
          <ThemeButton className="btn" />
          <form action={logoutAction}><button className="btn"><IconLogout width={20} height={20} aria-hidden="true" /> ออกจากระบบ</button></form>
        </div>
      </main>
    </div>
  );
}
