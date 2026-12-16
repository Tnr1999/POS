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
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <div className="card p-6 sm:p-8">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-sun text-onsun" aria-hidden="true"><IconPot width={28} height={28} /></span>
        <h1 className="mt-5 text-3xl">{shop?.name ?? "ร้านของฉัน"}</h1>
        <p className="hint mt-1 text-base">ใส่ PIN ของคุณ (หรือรหัสผ่านของร้าน) เพื่อเข้าใช้งาน</p>
        <LoginForm next={next ?? ""} />
      </div>
    </main>
  );
}
