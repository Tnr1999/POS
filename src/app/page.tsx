import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logoutAction } from "@/app/login/actions";
import { IconArrowRight, IconChevronRight, IconGear, IconLogout, IconStore, IconTent, IconUser } from "@/components/icons";
import { ThemeButton } from "@/components/ThemeButton";
import { currentSession } from "@/server/session";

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
  const owner = role === "OWNER";
  const me = session.name || (owner ? "เจ้าของ" : "พนักงาน");

  const cards = [
    { href: "/shop", title: "ร้าน", sub: "ขาย บิล ครัว", icon: <IconStore width={34} height={34} />, tone: "text-white", style: { background: "#8b4f25" } },
    { href: "/event", title: "บูธ", sub: "ออกงานนอกร้าน ขายของทำไว้แล้ว", icon: <IconTent width={34} height={34} />, tone: "text-white", style: { background: "#4e5b2a" } },
  ];

  return (
    <div className="min-h-dvh">
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col px-4 py-6 md:max-w-[58rem] md:justify-center md:px-8">
        <header>
          <p className="truncate text-ink-soft">สวัสดี {me}</p>
          <h1 className="text-[1.75rem] font-bold leading-tight md:text-3xl">วันนี้ทำงานที่ไหน</h1>
        </header>

        <ul className="mt-5 grid gap-3.5 md:grid-cols-2 md:gap-4">
          {cards.map((c) => (
            <li key={c.href}>
              <Link href={c.href} className="card group flex items-center gap-4 !rounded-[20px] p-4 transition-transform active:scale-[.99] motion-reduce:transition-none focus-visible:outline-offset-4">
                <span className={`grid h-16 w-16 shrink-0 place-items-center rounded-2xl ${c.tone}`} style={c.style} aria-hidden="true">{c.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xl font-bold leading-[1.45]">{c.title}</span>
                  <span className="block text-sm text-ink-soft">{c.sub}</span>
                </span>
                <IconArrowRight width={22} height={22} className="shrink-0 text-ink transition-transform group-hover:translate-x-1" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>

        {owner && (
          <section className="card mt-4 p-4" aria-label="เจ้าของ">
            <h2 className="mb-1 text-sm font-semibold text-ink-soft">เจ้าของ</h2>
            <ul className="divide-y divide-line">
              <li><Link href="/shop/settings" className="flex min-h-14 items-center gap-3 font-bold"><IconGear width={22} height={22} aria-hidden="true" /><span className="flex-1">ตั้งค่าร้าน</span><IconChevronRight width={20} height={20} aria-hidden="true" /></Link></li>
              <li><Link href="/shop/settings#s-staff" className="flex min-h-14 items-center gap-3 font-bold"><IconUser width={22} height={22} aria-hidden="true" /><span className="flex-1">พนักงาน</span><IconChevronRight width={20} height={20} aria-hidden="true" /></Link></li>
            </ul>
          </section>
        )}

        <div className="mt-auto flex gap-3 pt-8 md:mt-6 md:pt-0 [&>*]:min-w-0 [&>*]:flex-1 [&>*]:basis-0 [&_.btn]:w-full [&_svg]:shrink-0">
          <ThemeButton className="btn" />
          <form action={logoutAction}><button className="btn"><IconLogout width={20} height={20} aria-hidden="true" /> ออกจากระบบ</button></form>
        </div>
      </main>
    </div>
  );
}
