import type { Metadata } from "next";
import { listMenu } from "@/server/catalog";
import { customerData, customerVersion } from "@/server/live";
import { getShop } from "@/server/shop";
import { CustomerApp } from "./CustomerApp";

export const metadata: Metadata = { title: "สั่งอาหาร", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function CustomerPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const v = await customerVersion(token.slice(0, 64));
  const live = v === null ? null : await customerData(token.slice(0, 64));

  if (!live) {
    return (
      <div className="min-h-dvh">
        <main className="mx-auto flex min-h-dvh w-full max-w-[27.5rem] flex-col items-center justify-center gap-3 px-7 py-8 text-center md:max-w-[30rem]">
          <div
            aria-hidden
            className="grid size-16 place-items-center rounded-[1.25rem] bg-brand-wash text-brand"
          >
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="7" height="7" rx="1.2" />
              <rect x="14" y="3" width="7" height="7" rx="1.2" />
              <rect x="3" y="14" width="7" height="7" rx="1.2" />
              <path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v1" />
            </svg>
          </div>
          <h1 className="mt-2 text-2xl md:text-3xl">QR นี้ใช้ไม่ได้แล้ว</h1>
          <p className="text-ink-soft">ร้านอาจเปลี่ยน QR ของโต๊ะนี้ไปแล้ว ไม่ต้องห่วง สั่งต่อได้ง่ายๆ</p>
          <ol className="mt-3 w-full space-y-2 text-left">
            {["สแกน QR ที่ติดอยู่บนโต๊ะอีกครั้ง", "หรือยกมือเรียกพนักงาน ให้สั่งให้"].map((t, i) => (
              <li key={t} className="flex items-center gap-3 rounded-2xl border border-line bg-paper px-4 py-3.5">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-wash text-sm font-semibold text-brand">{i + 1}</span>
                <span>{t}</span>
              </li>
            ))}
          </ol>
        </main>
      </div>
    );
  }

  const [menu, shop] = await Promise.all([listMenu({ activeOnly: true, boothId: null }), getShop()]);
  return (
    <div className="min-h-dvh">
      <CustomerApp
        token={token}
        shopName={shop.name}
        menu={menu}
        initial={{ ...live, v: v ?? undefined }}
        extras={shop.serviceBp > 0}
      />
    </div>
  );
}
