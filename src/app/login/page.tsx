import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { IconStore } from "@/components/icons";
import { getShop } from "@/server/shop";
import { currentRole } from "@/server/session";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "เข้าสู่ระบบ" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reason?: string }> }) {
  if (await currentRole()) redirect("/");
  const { next, reason } = await searchParams;
  const shop = await getShop().catch(() => null);

  const name = shop?.name ?? "ร้านของฉัน";
  return (
    <main className="min-h-dvh lg:grid lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]">
      <section className="hidden flex-col justify-between bg-paper-deep p-12 lg:flex short:hidden" aria-hidden="true">
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 place-items-center rounded-[14px] bg-brand text-onbrand"><IconStore width={24} height={24} /></span>
          <span className="text-xl font-bold">{name}</span>
        </div>
        <div>
          <p className="text-[2.125rem] font-bold leading-[1.4]">ร้านและบูธ ในระบบเดียว</p>
          <p className="mt-1 text-[1.0625rem] text-ink-soft">ขาย เก็บเงิน ครัว และปิดยอด</p>
        </div>
      </section>
      <div className="mx-auto flex w-full max-w-[26rem] flex-col justify-center px-5 py-6 lg:max-w-[30rem] lg:px-10 short:py-3">
        <div className="mb-5 flex items-center gap-3 lg:hidden short:mb-2">
          <span className="grid h-12 w-12 place-items-center rounded-[14px] bg-brand text-onbrand" aria-hidden="true"><IconStore width={24} height={24} /></span>
          <span className="min-w-0 truncate text-xl font-bold">{name}</span>
        </div>
        <h1 className="text-[1.75rem] font-bold leading-[1.4]">เข้าสู่ระบบ</h1>
        <p className="text-[0.9375rem] text-ink-soft">ใส่ user และ PIN 6 หลักของคุณ</p>
        {reason === "moved" && <p role="status" className="my-3 rounded-xl bg-mustard-wash px-3 py-2 text-sm font-semibold">บัญชีนี้ถูกใช้ล็อกอินที่เครื่องอื่นแล้ว (1 บัญชีใช้ได้ทีละเครื่อง) ถ้าจะใช้เครื่องนี้ ใส่ PIN อีกครั้ง เครื่องอื่นจะถูกออกจากระบบ</p>}
        <LoginForm next={next ?? ""} />
      </div>
    </main>
  );
}
