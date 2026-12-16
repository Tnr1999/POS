import { ManageTabs } from "@/components/admin/ManageTabs";
import { lowStockItems } from "@/server/catalog";
import { requireRole } from "@/server/session";

export default async function ManageLayout({ children }: { children: React.ReactNode }) {
  await requireRole("OWNER");
  const low = await lowStockItems("shop");
  return (
    <>
      <ManageTabs area="shop" lowStock={low.length} />
      {children}
    </>
  );
}
