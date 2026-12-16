import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BoothTint } from "@/components/BoothTint";
import { Dashboard } from "@/components/Dashboard";
import { boothStyle } from "@/lib/boothColor";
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
  const [r, cashSales, closes] = await Promise.all([salesReport(today, today, id), boothCashSales(id, today), recentCloses(id)]);
  return (
    <PageContainer width="lg" style={boothStyle(booth.prefix)}>
      <BoothTint prefix={booth.prefix} />
      <header className="flex flex-wrap items-center gap-3">
        <span className="display bg-booth grid h-12 w-12 place-items-center rounded-xl text-2xl font-bold" aria-hidden="true">{booth.prefix}</span>
        <div className="mr-auto">
          <h1 className="text-2xl md:text-3xl">{booth.name}</h1>
          <p className="text-sm text-ink-faint">สรุปยอดขายประจำวัน · {today}</p>
        </div>
        <div className="seg" role="group" aria-label="มุมมอง">
          <Link href={`/event/${id}`}>ขาย</Link>
          <span aria-pressed="true">สรุปยอดวันนี้</span>
        </div>
      </header>
      <div className="mt-5"><Dashboard r={r} period="วันนี้" /></div>
      <BoothClosePanel
        boothId={id}
        cashSales={cashSales}
        today={today}
        closes={closes.map((c) => ({ id: c.id, day: c.day, float: c.float, cashSales: c.cashSales, expected: c.expected, counted: c.counted, diff: c.diff, note: c.note, staffName: c.staffName, createdAt: c.createdAt.toISOString() }))}
      />
    </PageContainer>
  );
}
