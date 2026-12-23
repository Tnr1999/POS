import type { Metadata } from "next";
import { Dashboard } from "@/components/Dashboard";
import { PageHeader } from "@/components/PageHeader";
import { PageContainer } from "@/components/ui";
import { recentShopCloses, shopCashSales } from "@/server/closing";
import { salesReport, shopBillsOn, todayInShop } from "@/server/reports";
import { denyKitchen, requireRole } from "@/server/session";
import { ShopCloseView } from "./ShopCloseView";

export const metadata: Metadata = { title: "ปิดร้าน" };
export const dynamic = "force-dynamic";

/** End of the day for the restaurant: today's numbers, the drawer count, and today's bills (where one can be taken back). */
export default async function ShopClosePage() {
  await requireRole("STAFF", "SHOP");
  await denyKitchen();
  const today = todayInShop();
  const [r, cashSales, closes, bills] = await Promise.all([salesReport(today, today, undefined, "shop"), shopCashSales(today), recentShopCloses(), shopBillsOn(today)]);
  return (
    <PageContainer width="report">
      <PageHeader title="ปิดร้าน" hint={`สรุปยอดขายประจำวัน · ${today}`} />
      <div className="mt-4"><Dashboard r={r} period="วันนี้" showTable aside={
        <ShopCloseView
        cashSales={cashSales}
        today={today}
        closes={closes.map((c) => ({ id: c.id, day: c.day, float: c.float, cashSales: c.cashSales, expected: c.expected, counted: c.counted, diff: c.diff, note: c.note, staffName: c.staffName, createdAt: c.createdAt.toISOString() }))}
        bills={bills}
      />
      } /></div>
    </PageContainer>
  );
}
