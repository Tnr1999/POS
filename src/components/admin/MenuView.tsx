import { MenuManager } from "@/app/(staff)/_admin/menu/MenuManager";
import { uploadsEnabled } from "@/server/storage";
import { listBooths, listMenu } from "@/server/catalog";

/** Menu admin for one area: the restaurant's own menu, or the booths' menus. */
export async function MenuView({ area }: { area: "shop" | "event" }) {
  const [menu, booths] = await Promise.all([listMenu(), area === "event" ? listBooths() : Promise.resolve([])]);
  const items = menu.items.filter((i) => (area === "shop" ? i.boothId === null : i.boothId !== null));
  return <MenuManager area={area} items={items} categories={menu.categories} booths={booths.map((b) => ({ id: b.id, name: b.name, prefix: b.prefix }))} canUpload={uploadsEnabled()} />;
}
