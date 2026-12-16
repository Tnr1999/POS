import Link from "next/link";
import { StockRow } from "@/app/(staff)/_admin/stock/StockRow";
import { PageHeader } from "@/components/PageHeader";
import { IconBox } from "@/components/icons";
import { dateTime } from "@/lib/time";
import { isLow } from "@/lib/stock";
import { stockOverview } from "@/server/catalog";
import { EmptyState, PageContainer } from "@/components/ui";

const REASON = { SALE: "ขาย", RESTORE: "คืนจากการยกเลิก", RESTOCK: "เติมของ", ADJUST: "ปรับตามที่นับ" } as const;

/** Stock levels and history for one area. Only items with "ตัดสต็อก" switched on appear here. */
export async function StockView({ area }: { area: "shop" | "event" }) {
  const { items, movements } = await stockOverview(area);
  return (
    <PageContainer width="md">
      <PageHeader
        title={area === "shop" ? "สต็อกร้านอาหาร" : "สต็อกของบูธ"}
        icon={<IconBox />}
        back={{ href: `/${area}/manage`, label: "จัดการ" }}
        hint={<>ตัดให้อัตโนมัติเมื่อขาย และคืนให้เมื่อยกเลิกบิล ของหมดแล้วจะขึ้นว่า “หมดแล้ว” ทันที เปิดตัดสต็อกของเมนูใหม่ได้ที่ <Link href={`/${area}/menu`} className="font-medium underline">หน้าเมนู</Link></>}
      />

      {items.some((i) => i.active && isLow(i.stock)) && (
        <p role="status" className="mb-4 rounded-2xl bg-chili-wash px-4 py-3 text-sm font-medium text-chili-deep">
          ใกล้หมด: {items.filter((i) => i.active && isLow(i.stock)).map((i) => `${i.name} ${i.stock <= 0 ? "(หมดแล้ว)" : `(เหลือ ${i.stock})`}`).join(" · ")}
        </p>
      )}

      {items.length === 0 ? (
        <EmptyState icon={<IconBox />} title="ยังไม่มีเมนูที่ตัดสต็อก" hint="เปิด “ตัดสต็อก” ในหน้าเมนูของรายการที่ต้องนับ เช่น เบียร์" />
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {items.map((i) => <StockRow key={i.id} item={i} where={i.booth?.name} />)}
        </ul>
      )}

      <h2 className="mb-3 mt-10 text-lg font-semibold">ประวัติล่าสุด</h2>
      <ul className="card divide-y divide-line overflow-hidden text-[.95rem]">
        {movements.length === 0 && <li className="px-4 py-5 text-ink-faint">ยังไม่มีความเคลื่อนไหว</li>}
        {movements.map((m) => (
          <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
            <span className="min-w-0 flex-1">
              {m.menuItem.name}
              <span className="block text-xs text-ink-faint">{REASON[m.reason]}{m.note ? ` · ${m.note}` : ""} · {dateTime(m.createdAt)}</span>
            </span>
            <span className={`num display ${m.delta < 0 ? "text-chili-deep" : "text-ok"}`}>{m.delta > 0 ? "+" : ""}{m.delta}</span>
            <span className="num w-14 text-right text-ink-faint">→ {m.balance}</span>
          </li>
        ))}
      </ul>
    </PageContainer>
  );
}
