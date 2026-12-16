import type { Metadata } from "next";
import { ManageHub } from "@/components/admin/ManageHub";
import { lowStockItems } from "@/server/catalog";
import { requireRole } from "@/server/session";

export const metadata: Metadata = { title: "จัดการ" };

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireRole("OWNER");
  const low = await lowStockItems("event");
  return <ManageHub area="event" lowStock={low.length} />;
}
