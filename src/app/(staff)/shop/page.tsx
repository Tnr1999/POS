import type { Metadata } from "next";
import { listMenu } from "@/server/catalog";
import { boardData, liveVersion } from "@/server/live";
import { denyKitchen } from "@/server/session";
import { vapidPublicKey } from "@/server/push";
import { getShop } from "@/server/shop";
import { slipReady } from "@/server/slip";
import { FloorHome } from "./FloorHome";
import { SellScreen } from "./SellScreen";

export const metadata: Metadata = { title: "โต๊ะ" };
export const dynamic = "force-dynamic";

/**
 * /shop is the floor plan. `?table=<id>`, `?order=<id>` or `?takeaway=1` opens the sell screen already
 * pointed at that table / bill / a new takeaway bill.
 */
export default async function ShopHome({ searchParams }: { searchParams: Promise<{ table?: string; order?: string; takeaway?: string }> }) {
  await denyKitchen();
  const sp = await searchParams;
  const [v, board] = await Promise.all([liveVersion(), boardData()]);
  const initial = { v, ...board };
  if (!sp.table && !sp.order && !sp.takeaway) return <FloorHome initial={initial} pushKey={vapidPublicKey()} />;
  const [menu, shop, slipEnabled] = await Promise.all([listMenu({ activeOnly: true, boothId: null }), getShop(), slipReady()]);
  const start = sp.table ? { kind: "table" as const, tableId: sp.table } : sp.order ? { kind: "order" as const, orderId: sp.order } : { kind: "takeaway" as const };
  return <SellScreen initial={initial} menu={menu} shop={{ serviceBp: shop.serviceBp, promptPayId: shop.promptPayId }} slipEnabled={slipEnabled} start={start} />;
}
