import type { Metadata } from "next";
import { boardData, liveVersion } from "@/server/live";
import { getShop } from "@/server/shop";
import { PosBoard } from "../PosBoard";

export const metadata: Metadata = { title: "บิลและโต๊ะ" };
export const dynamic = "force-dynamic";

export default async function PosPage() {
  const [v, board, shop] = await Promise.all([liveVersion(), boardData(), getShop()]);
  return (
    <PosBoard
      initial={{ v, ...board }}
      shop={{ serviceBp: shop.serviceBp, promptPayId: shop.promptPayId }}
    />
  );
}
