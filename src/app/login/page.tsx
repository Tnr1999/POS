import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getShop } from "@/server/shop";
import { currentRole } from "@/server/session";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "เข้าสู่ระบบ" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await currentRole()) redirect("/");
  const { next } = await searchParams;
  const shop = await getShop().catch(() => null);

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-10">
      <p className="stamp self-start text-sm">พนักงาน</p>
      <h1 className="mt-4 text-4xl">{shop?.name ?? "ร้านของฉัน"}</h1>
      <p className="mt-2 text-ink-soft">ใส่ PIN ของคุณ (หรือรหัสผ่านของร้าน) เพื่อเข้าใช้งาน</p>
      <LoginForm next={next ?? ""} />
    </main>
  );
}
