import type { Metadata } from "next";
import { listMenu } from "@/server/catalog";
import { boardData, liveVersion } from "@/server/live";
import { getShop } from "@/server/shop";
import { SellScreen } from "./SellScreen";

export const metadata: Metadata = { title: "สั่งอาหาร" };
export const dynamic = "force-dynamic";

/** `?table=<id>` or `?order=<id>` opens the till already pointed at that table / bill (used by the bills page). */
export default async function SellPage({ searchParams }: { searchParams: Promise<{ table?: string; order?: string }> }) {
  const sp = await searchParams;
  const [v, board, menu, shop] = await Promise.all([liveVersion(), boardData(), listMenu({ activeOnly: true, boothId: null }), getShop()]);
  const start = sp.table ? { kind: "table" as const, tableId: sp.table } : sp.order ? { kind: "order" as const, orderId: sp.order } : { kind: "takeaway" as const };
  return <SellScreen initial={{ v, ...board }} menu={menu} shop={{ serviceBp: shop.serviceBp, promptPayId: shop.promptPayId }} start={start} />;
}
