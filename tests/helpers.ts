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
    `TRUNCATE "StockMovement","OrderItem","Order","MenuItem","Category","Table","Shop" RESTART IDENTITY CASCADE`,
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
