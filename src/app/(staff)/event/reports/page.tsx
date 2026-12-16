import type { Metadata } from "next";
import { ReportView, type ReportParams } from "@/components/report/ReportView";
import { requireRole } from "@/server/session";

export const metadata: Metadata = { title: "รายงานยอดขาย" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<ReportParams> }) {
  await requireRole("OWNER");
  return <ReportView area="event" searchParams={await searchParams} />;
}
