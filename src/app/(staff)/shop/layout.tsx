import { currentSession, requireRole } from "@/server/session";
import { lowStockItems } from "@/server/catalog";
import { getShop } from "@/server/shop";
import { AreaShell } from "../AreaShell";
import { CounterPrinterHost } from "./CounterPrinter";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const [role, shop, session] = [await requireRole("STAFF", "SHOP"), await getShop(), await currentSession()];
  // The stock button on the rail wears a red count of dishes that are low or sold out (owners only: stock is an owner screen).
  const lowStock = role === "OWNER" ? (await lowStockItems("shop")).length : 0;
  return <AreaShell area="shop" role={role} shopName={shop.name} userName={session?.name} switchable={session?.area === "ALL"} lowStock={lowStock} kitchenOnly={session?.area === "KITCHEN"}>{/* the kitchen and bar screens have no printer */}{session?.area !== "KITCHEN" && <CounterPrinterHost />}{children}</AreaShell>;
}
