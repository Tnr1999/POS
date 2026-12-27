import { vi } from "vitest";

// `server-only` throws outside a Next server bundle; in tests we ARE the server.
vi.mock("server-only", () => ({}));

export async function db() {
  return (await import("@/server/db")).prisma;
}

/** Wipe all data (keeps the schema) so each test starts clean. */
export async function reset() {
  const prisma = await db();
  await prisma.$executeRawUnsafe(
    `TRUNCATE "ShopClose", "BoothClose", "Staff", "AuditLog","PushSubscription","StockMovement","OrderItem","Order","MenuItem","Category","Booth","Table","Shop" RESTART IDENTITY CASCADE`,
  );
}

export async function seedMenu() {
  const prisma = await db();
  const cat = await prisma.category.create({ data: { name: "จานเดียว" } });
  const rice = await prisma.menuItem.create({ data: { name: "ข้าวกะเพรา", price: 6000, categoryId: cat.id } });
  const cake = await prisma.menuItem.create({
    data: { name: "เค้กช็อกโกแลต", price: 12000, trackStock: true, stock: 3, categoryId: cat.id },
  });
  const table = await prisma.table.create({ data: { name: "โต๊ะ 1", token: "tok-table-1" } });
  return { rice, cake, table };
}

/** Open a table and return the token on its QR (the permanent table token no longer opens anything). */
export async function openToken(tableId: string): Promise<string> {
  const { openTable } = await import("@/server/tableSession");
  return (await openTable(tableId, { print: false })).token;
}

/** Two booths: rice (no stock counting) and beer (counted, 5 left). */
export async function seedBooths() {
  const prisma = await db();
  const riceBooth = await prisma.booth.create({ data: { name: "บูธข้าว", prefix: "A", sort: 1 } });
  const beerBooth = await prisma.booth.create({ data: { name: "บูธเบียร์", prefix: "B", sort: 2 } });
  const rice = await prisma.menuItem.create({ data: { name: "ข้าวผัด", price: 5000, boothId: riceBooth.id } });
  const beer = await prisma.menuItem.create({ data: { name: "เบียร์", price: 8000, boothId: beerBooth.id, trackStock: true, stock: 5 } });
  return { riceBooth, beerBooth, rice, beer };
}
