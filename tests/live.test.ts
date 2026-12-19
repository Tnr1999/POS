import { beforeEach, describe, expect, it } from "vitest";
import { db, reset, seedBooths, seedMenu } from "./helpers";

beforeEach(reset);

describe("polling fingerprints", () => {
  it("booth: a menu edit changes the version, a sale keeps the menu part, and a slim answer carries only stock", async () => {
    const { boothVersion, menuPartOf, boothDataSlim } = await import("@/server/booth");
    const { boothSale } = await import("@/server/orders");
    const { beerBooth, beer } = await seedBooths();
    const prisma = await db();

    const v1 = await boothVersion(beerBooth.id);
    await prisma.menuItem.update({ where: { id: beer.id }, data: { price: 9000 } });
    const v2 = await boothVersion(beerBooth.id);
    expect(v2).not.toBe(v1);
    expect(menuPartOf(v2)).not.toBe(menuPartOf(v1)); // price edit = new menu

    await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", submissionId: "live-1" });
    const v3 = await boothVersion(beerBooth.id);
    expect(v3).not.toBe(v2);
    expect(menuPartOf(v3)).toBe(menuPartOf(v2)); // a sale is not a menu change

    const slim = await boothDataSlim(beerBooth.id, true);
    expect(slim?.items).toEqual([]);
    expect(slim?.stock).toEqual({ [beer.id]: 4 });
    expect(slim?.today.bills).toBe(1);
    const full = await boothDataSlim(beerBooth.id, false);
    expect(full?.items.length).toBe(1);
  });

  it("booth: picking an icon reaches every device (menu part changes) and rides along in the menu", async () => {
    const { boothVersion, menuPartOf, boothDataSlim } = await import("@/server/booth");
    const { saveCategory, saveItem, listMenu } = await import("@/server/catalog");
    const { beerBooth, beer } = await seedBooths();
    const prisma = await db();
    const v1 = await boothVersion(beerBooth.id);
    await saveItem(beer.id, { name: beer.name, description: null, price: beer.price, imageUrl: null, categoryId: null, boothId: beerBooth.id, active: true, trackStock: true, icon: "beer-bottle" });
    const v2 = await boothVersion(beerBooth.id);
    expect(menuPartOf(v2)).not.toBe(menuPartOf(v1));
    expect((await boothDataSlim(beerBooth.id, false))?.items[0].icon).toBe("beer-bottle");
    // omitting icon leaves it; null clears it
    await saveItem(beer.id, { name: beer.name, description: null, price: beer.price, imageUrl: null, categoryId: null, boothId: beerBooth.id, active: true, trackStock: true });
    expect((await prisma.menuItem.findUnique({ where: { id: beer.id } }))?.icon).toBe("beer-bottle");
    await saveItem(beer.id, { name: beer.name, description: null, price: beer.price, imageUrl: null, categoryId: null, boothId: beerBooth.id, active: true, trackStock: true, icon: null });
    expect((await prisma.menuItem.findUnique({ where: { id: beer.id } }))?.icon).toBeNull();
    await saveCategory(null, { name: "เบียร์", icon: "beer-bucket" });
    expect((await listMenu()).categories.find((c) => c.name === "เบียร์")?.icon).toBe("beer-bucket");
  });

  it("shop: renaming a table changes the version", async () => {
    const { liveVersion } = await import("@/server/live");
    const { table } = await seedMenu();
    const prisma = await db();
    const v1 = await liveVersion();
    await prisma.table.update({ where: { id: table.id }, data: { name: "โต๊ะ VIP" } });
    expect(await liveVersion()).not.toBe(v1);
  });

  it("customer: changes with the bill and the stock, null for an unknown table", async () => {
    const { customerVersion } = await import("@/server/live");
    const { placeOrder } = await import("@/server/orders");
    const { cake, table } = await seedMenu();
    expect(await customerVersion("nope")).toBeNull();
    const v1 = await customerVersion(table.token);
    expect(await customerVersion(table.token)).toBe(v1); // idle = identical
    await placeOrder({ tableId: table.id, lines: [{ menuItemId: cake.id, qty: 1 }], source: "CUSTOMER", submissionId: "live-c1" });
    expect(await customerVersion(table.token)).not.toBe(v1);
  });

  it("stock overview: newest 8 movements of each item in one go", async () => {
    const { stockOverview } = await import("@/server/catalog");
    const { beerBooth, beer } = await seedBooths();
    const prisma = await db();
    const quiet = await prisma.menuItem.create({ data: { name: "น้ำ", price: 1000, boothId: beerBooth.id, trackStock: true, stock: 1 } });
    for (let i = 0; i < 10; i++) await prisma.stockMovement.create({ data: { menuItemId: beer.id, reason: "RESTOCK", delta: 1, balance: 5 + i } });
    await prisma.stockMovement.create({ data: { menuItemId: quiet.id, reason: "RESTOCK", delta: 1, balance: 1 } });
    const { movements } = await stockOverview("event");
    expect(movements.filter((m) => m.menuItemId === beer.id).length).toBe(8);
    expect(movements.filter((m) => m.menuItemId === quiet.id).length).toBe(1);
  });
});
