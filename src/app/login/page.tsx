import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { IconPot } from "@/components/icons";
import { getShop } from "@/server/shop";
import { currentRole } from "@/server/session";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "เข้าสู่ระบบ" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await currentRole()) redirect("/");
  const { next } = await searchParams;
  const shop = await getShop().catch(() => null);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-start px-4 py-4 [@media(max-height:599px)_and_(orientation:portrait)]:py-2 sm:justify-center sm:py-10 short:max-w-3xl short:justify-center short:py-3">
      <div className="card p-5 [@media(max-height:599px)_and_(orientation:portrait)]:p-4 sm:p-8 short:flex short:items-center short:gap-8 short:p-4">
        <div className="short:flex-1">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand text-onbrand sm:h-14 sm:w-14" aria-hidden="true"><IconPot width={24} height={24} /></span>
          <h1 className="mt-2 text-2xl sm:mt-5 sm:text-3xl">{shop?.name ?? "ร้านของฉัน"}</h1>
          <p className="hint mt-1 text-sm sm:text-base">ใส่ PIN ของคุณ (หรือรหัสผ่านของร้าน) เพื่อเข้าใช้งาน</p>
        </div>
        <div className="short:flex-1"><LoginForm next={next ?? ""} /></div>
      </div>
    </main>
  );
}
