import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { IconPot } from "@/components/icons";
import { getShop } from "@/server/shop";
import { currentRole } from "@/server/session";
import { loginNames } from "@/server/staff";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "เข้าสู่ระบบ" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await currentRole()) redirect("/");
  const { next } = await searchParams;
  const shop = await getShop().catch(() => null);
  const names = await loginNames().catch(() => []);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-start px-4 py-4 sm:justify-center sm:py-10 lg:max-w-[64rem] lg:px-7 short:max-w-3xl short:justify-center short:py-3">
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_23.75rem] lg:items-stretch lg:gap-6 short:block">
        <div className="hidden flex-col gap-4 lg:flex short:hidden">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand text-lg font-bold text-onbrand" aria-hidden="true">{(shop?.name ?? "ร").trim().charAt(0) || "ร"}</span>
            <h1 className="text-xl font-semibold">{shop?.name ?? "ร้านของฉัน"}</h1>
          </div>
          <p className="text-sm text-ink-faint">ใส่ PIN ของคุณ หรือรหัสผ่านของร้านเพื่อเข้าใช้งาน</p>
          <div className="surface mt-2 grid flex-1 place-items-center p-10 text-center text-ink-faint">
            <div><span className="mx-auto grid h-24 w-24 place-items-center rounded-[28px] bg-brand-wash text-brand" aria-hidden="true"><IconPot width={52} height={52} /></span><p className="mt-4">ลืม PIN ให้เจ้าของร้านตั้งใหม่ในหน้า จัดการ</p></div>
          </div>
        </div>
        <div className="surface p-5 sm:p-8 lg:p-6 short:flex short:items-center short:gap-8 short:p-4">
          <div className="short:flex-1 lg:hidden short:block">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand text-onbrand sm:h-14 sm:w-14" aria-hidden="true"><IconPot width={24} height={24} /></span>
            <h1 className="mt-2 text-2xl sm:mt-5 sm:text-3xl">{shop?.name ?? "ร้านของฉัน"}</h1>
            <p className="hint mt-1 text-sm sm:text-base">ใส่ PIN ของคุณ (หรือรหัสผ่านของร้าน) เพื่อเข้าใช้งาน</p>
          </div>
          <div className="short:flex-1"><LoginForm next={next ?? ""} names={names} /></div>
        </div>
      </div>
    </main>
  );
}
