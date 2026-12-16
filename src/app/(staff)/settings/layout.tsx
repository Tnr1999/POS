import { requireRole } from "@/server/session";
import { getShop } from "@/server/shop";
import { AreaShell } from "../AreaShell";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const [role, shop] = [await requireRole("OWNER"), await getShop()];
  return <AreaShell area="neutral" role={role} shopName={shop.name}>{children}</AreaShell>;
}
