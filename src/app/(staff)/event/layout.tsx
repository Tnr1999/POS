import { currentSession, requireRole } from "@/server/session";
import { getShop } from "@/server/shop";
import { AreaShell } from "../AreaShell";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const [role, shop, session] = [await requireRole("STAFF", "EVENT"), await getShop(), await currentSession()];
  return <AreaShell area="event" role={role} shopName={shop.name} userName={session?.name} switchable={session?.area === "ALL"}>{children}</AreaShell>;
}
