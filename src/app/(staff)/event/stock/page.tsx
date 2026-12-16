import type { Metadata } from "next";
import { StockView } from "@/components/admin/StockView";
import { requireRole } from "@/server/session";

export const metadata: Metadata = { title: "สต็อก" };
export const dynamic = "force-dynamic";

export default async function Page() {
  await requireRole("OWNER");
  return <StockView area="event" />;
}
