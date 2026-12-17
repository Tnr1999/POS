import Link from "next/link";
import { StockBoard } from "@/app/(staff)/_admin/stock/StockBoard";
import { PageHeader } from "@/components/PageHeader";
import { IconBox } from "@/components/icons";
import { stockOverview } from "@/server/catalog";
import { PageContainer } from "@/components/ui";

/** Stock levels and an adjust panel for one area. Only items with "ตัดสต็อก" switched on appear here. */
export async function StockView({ area }: { area: "shop" | "event" }) {
  const { items, movements } = await stockOverview(area);
  return (
    <PageContainer width="xl">
      <PageHeader
        title={area === "shop" ? "สต็อก" : "สต็อกบูธ"}
        icon={<IconBox />}
        hint={<>ตัดให้อัตโนมัติเมื่อขาย และคืนให้เมื่อยกเลิกบิล ของหมดแล้วจะขึ้นว่า “หมดแล้ว” ทันที เปิดตัดสต็อกของเมนูใหม่ได้ที่ <Link href={`/${area}/menu`} className="font-medium underline">หน้าเมนู</Link></>}
      />
      <StockBoard
        isBooth={area === "event"}
        items={items.map((i) => ({ id: i.id, name: i.name, stock: i.stock, active: i.active, booth: i.booth?.name ?? null }))}
        moves={movements.map((m) => ({ id: m.id, itemId: m.menuItemId, reason: m.reason, delta: m.delta, balance: m.balance, note: m.note, at: m.createdAt.toISOString() }))}
      />
    </PageContainer>
  );
}
