import type { Metadata } from "next";
import { listMenu } from "@/server/catalog";
import { boardData, liveVersion } from "@/server/live";
import { getShop } from "@/server/shop";
import { PosBoard } from "./PosBoard";

export const metadata: Metadata = { title: "หน้าขาย" };
export const dynamic = "force-dynamic";

export default async function PosPage() {
  const [v, board, menu, shop] = await Promise.all([liveVersion(), boardData(), listMenu({ activeOnly: true, boothId: null }), getShop()]);
  return (
    <PosBoard
      initial={{ v, ...board }}
      menu={menu}
      shop={{ vatBp: shop.vatBp, vatIncluded: shop.vatIncluded, serviceBp: shop.serviceBp, promptPayId: shop.promptPayId }}
    />
  );
}
