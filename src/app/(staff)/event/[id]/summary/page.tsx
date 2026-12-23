import { PageHeader } from "@/components/PageHeader";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RememberBooth } from "../../RememberBooth";
import { BoothTint } from "@/components/BoothTint";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Dashboard } from "@/components/Dashboard";
import { reportVersion } from "@/server/reportVersion";
import { boothColor, boothStyle } from "@/lib/boothColor";
import { boothCashSales, recentCloses } from "@/server/closing";
import { prisma } from "@/server/db";
import { salesReport, todayInShop } from "@/server/reports";
import { BoothClosePanel } from "./BoothClose";
import { PageContainer } from "@/components/ui";

export const metadata: Metadata = { title: "สรุปยอดวันนี้" };
export const dynamic = "force-dynamic";

/** Today's numbers for one booth. Open to staff: it is what a booth needs to see when closing. */
export default async function BoothSummary({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const booth = await prisma.booth.findUnique({ where: { id }, select: { id: true, name: true, prefix: true, active: true } });
  if (!booth || !booth.active) notFound();
  const today = todayInShop();
  const v = await reportVersion("event", id); // before the data, so a change in between is caught by the next check
  const [r, cashSales, closes] = await Promise.all([salesReport(today, today, id), boothCashSales(id, today), recentCloses(id)]);
  return (
    <PageContainer width="report" style={boothStyle(booth.prefix)}>
      <BoothTint prefix={booth.prefix} />
      <AutoRefresh v={v} url={`/api/live/report/event?booth=${encodeURIComponent(id)}`} intervalMs={15000} />
      <RememberBooth id={booth.id} name={booth.name} />
      <PageHeader
        lead={<span className="h-10 w-1 shrink-0 rounded-sm" style={{ background: boothColor(booth.prefix) }} aria-hidden="true" />}
        title={booth.name}
        hint={`สรุปยอดขายประจำวัน · ${today}`}
      />
      <div className="mt-4"><Dashboard r={r} period="วันนี้" aside={
<BoothClosePanel
        boothId={id}
        cashSales={cashSales}
        today={today}
        closes={closes.map((c) => ({ id: c.id, day: c.day, float: c.float, cashSales: c.cashSales, expected: c.expected, counted: c.counted, diff: c.diff, note: c.note, staffName: c.staffName, createdAt: c.createdAt.toISOString() }))}
      />
      } /></div>
    </PageContainer>
  );
}
