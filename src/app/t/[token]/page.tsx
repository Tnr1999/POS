import type { Metadata } from "next";
import { listMenu } from "@/server/catalog";
import { customerData } from "@/server/live";
import { getShop } from "@/server/shop";
import { CustomerApp } from "./CustomerApp";

export const metadata: Metadata = { title: "สั่งอาหาร", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function CustomerPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const live = await customerData(token.slice(0, 64));

  if (!live) {
    return (
      <div data-area="shop" className="min-h-dvh">
        <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
          <p className="stamp self-start text-sm">QR ใช้ไม่ได้</p>
          <h1 className="mt-4 text-3xl">ไม่พบโต๊ะนี้</h1>
          <p className="mt-2 text-ink-soft">QR นี้อาจหมดอายุหรือถูกเปลี่ยนแล้ว กรุณาเรียกพนักงานเพื่อขอสั่งอาหาร หรือสแกน QR ใหม่ที่โต๊ะ</p>
        </main>
      </div>
    );
  }

  const [menu, shop] = await Promise.all([listMenu({ activeOnly: true, boothId: null }), getShop()]);
  return (
    <div data-area="shop" className="min-h-dvh">
      <CustomerApp
        token={token}
        shopName={shop.name}
        menu={menu}
        initial={live}
        extras={shop.serviceBp > 0 || (shop.vatBp > 0 && !shop.vatIncluded)}
      />
    </div>
  );
}
