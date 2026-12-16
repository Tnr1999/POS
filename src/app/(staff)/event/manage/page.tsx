import type { Metadata } from "next";
import { ManageHub } from "@/components/admin/ManageHub";
import { requireRole } from "@/server/session";

export const metadata: Metadata = { title: "จัดการ" };

export default async function Page() {
  await requireRole("OWNER");
  return <ManageHub area="event" />;
}
