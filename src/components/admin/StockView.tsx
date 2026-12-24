import { StockBoard } from "@/app/(staff)/_admin/stock/StockBoard";
import { stockOverview } from "@/server/catalog";
import { PageContainer } from "@/components/ui";

/** Stock levels and an adjust panel for one area. Only items with "ตัดสต็อก" switched on appear here. */
export async function StockView({ area }: { area: "shop" | "event" }) {
  const { items, movements } = await stockOverview(area);
  return (
    <PageContainer width="tool">
      <StockBoard
        isBooth={area === "event"}
        items={items.map((i) => ({ id: i.id, name: i.name, stock: i.stock, active: i.active, booth: i.booth?.name ?? null, imageUrl: i.imageUrl, icon: i.icon }))}
        moves={movements.map((m) => ({ id: m.id, itemId: m.menuItemId, reason: m.reason, delta: m.delta, balance: m.balance, note: m.note, at: m.createdAt.toISOString() }))}
      />
    </PageContainer>
  );
}
