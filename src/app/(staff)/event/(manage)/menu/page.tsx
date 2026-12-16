import type { Metadata } from "next";
import { MenuView } from "@/components/admin/MenuView";
import { requireRole } from "@/server/session";

export const metadata: Metadata = { title: "เมนู" };
export const dynamic = "force-dynamic";

export default async function Page() {
  await requireRole("OWNER");
  return <MenuView area="event" />;
}
