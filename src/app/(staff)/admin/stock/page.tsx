import type { Metadata } from "next";
import Link from "next/link";
import { stockOverview } from "@/server/catalog";
import { requireRole } from "@/server/session";
import { dateTime } from "@/lib/time";
import { StockRow } from "./StockRow";

export const metadata: Metadata = { title: "สต็อก" };
export const dynamic = "force-dynamic";

const REASON = { SALE: "ขาย", RESTORE: "คืนจากการยกเลิก", RESTOCK: "เติมของ", ADJUST: "ปรับตามที่นับ" } as const;

export default async function StockAdmin() {
  await requireRole("OWNER");
  const { items, movements } = await stockOverview();
  return (
    <main className="mx-auto max-w-3xl px-4 py-6 md:px-6">
      <h1 className="text-2xl md:text-3xl">สต็อก</h1>
      <p className="mt-2 text-ink-soft">
        แสดงเฉพาะเมนูที่เปิด “ตัดสต็อก” ไว้ ระบบตัดให้อัตโนมัติเมื่อมีออเดอร์ และคืนให้เมื่อยกเลิก ถ้าของหมดลูกค้าจะเห็นว่า “หมดแล้ว” ทันที
        เปิดตัดสต็อกของเมนูใหม่ได้ที่ <Link href="/admin/menu" className="underline">หน้าเมนู</Link>
      </p>

      {items.length === 0 ? (
        <p className="mt-8 rounded-md border-[1.5px] border-dashed border-line px-4 py-10 text-center text-ink-faint">ยังไม่มีเมนูที่ตัดสต็อก</p>
      ) : (
        <ul className="mt-6 divide-y divide-line border-y border-line">
          {items.map((i) => <StockRow key={i.id} item={i} />)}
        </ul>
      )}

      <h2 className="mt-10 text-xl">ประวัติล่าสุด</h2>
      <ul className="mt-2 divide-y divide-line border-y border-line text-[.95rem]">
        {movements.length === 0 && <li className="py-4 text-ink-faint">ยังไม่มีความเคลื่อนไหว</li>}
        {movements.map((m) => (
          <li key={m.id} className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1">
              {m.menuItem.name}
              <span className="block text-xs text-ink-faint">{REASON[m.reason]}{m.note ? ` · ${m.note}` : ""} · {dateTime(m.createdAt)}</span>
            </span>
            <span className={`num display ${m.delta < 0 ? "text-chili-deep" : "text-herb"}`}>{m.delta > 0 ? "+" : ""}{m.delta}</span>
            <span className="num w-14 text-right text-ink-faint">→ {m.balance}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
