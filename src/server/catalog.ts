import "server-only";
import { randomBytes } from "node:crypto";
import type { OptionGroup } from "@/lib/options";
import { LOW_STOCK } from "@/lib/stock";
import { Prisma, type StockReason, type Station } from "@/generated/prisma/client";
import { prisma } from "./db";
import { DomainError } from "./errors";

export type CategoryInput = { name: string; /** shop kitchen/bar routing; omit = leave as is */ station?: Station; /** icon key; null = guess from the name; omit = leave as is */ icon?: string | null };
export type ItemInput = {
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  categoryId: string | null;
  /** icon key shown when there is no photo; null = use the category's; omit = leave as is */
  icon?: string | null;
  /** null = follow the category; undefined = leave as is (booth items never use it) */
  station?: Station | null;
  boothId: string | null;
  active: boolean;
  trackStock: boolean;
  /** Booth items only; [] for everything else. */
  options?: OptionGroup[];
};

/**
 * Everything a menu picker needs, ordered the way it should be shown.
 * `boothId`: omit = every item (admin); null = the shop-wide menu used for table
 * ordering; a string = only that booth's items.
 */
export async function listMenu(opts: { activeOnly?: boolean; boothId?: string | null } = {}) {
  const [categories, items] = await Promise.all([
    prisma.category.findMany({ orderBy: [{ sort: "asc" }, { name: "asc" }], select: { id: true, name: true, station: true, icon: true } }),
    prisma.menuItem.findMany({
      where: { ...(opts.activeOnly ? { active: true } : {}), ...(opts.boothId !== undefined ? { boothId: opts.boothId } : {}) },
      orderBy: [{ sort: "asc" }, { name: "asc" }],
      select: {
        id: true, name: true, description: true, price: true, imageUrl: true, icon: true,
        active: true, trackStock: true, stock: true, categoryId: true, station: true, boothId: true, options: true,
      },
    }),
  ]);
  return { categories, items };
}
export type Menu = Awaited<ReturnType<typeof listMenu>>;

export async function saveCategory(id: string | null, data: CategoryInput) {
  if (id) await prisma.category.update({ where: { id }, data });
  else {
    const last = await prisma.category.aggregate({ _max: { sort: true } });
    await prisma.category.create({ data: { ...data, sort: (last._max.sort ?? 0) + 1 } });
  }
}

export async function deleteCategory(id: string) {
  await prisma.category.delete({ where: { id } }); // its items become "uncategorised"
}

export async function saveItem(id: string | null, data: ItemInput): Promise<string> {
  if (id) {
    await prisma.menuItem.update({ where: { id }, data });
    return id;
  }
  const last = await prisma.menuItem.aggregate({ _max: { sort: true } });
  const created = await prisma.menuItem.create({ data: { ...data, sort: (last._max.sort ?? 0) + 1 }, select: { id: true } });
  return created.id;
}

/**
 * Put some dishes of ONE menu (the shop's, or one booth's) in the order the owner chose. `orderedIds` is the new order of just
 * those dishes (e.g. one category's); they swap among the places they already held, everything else stays where it was.
 * The whole menu is then numbered 1..n, so ties (items never ordered by hand) are settled once and stay settled.
 */
export async function reorderMenu(boothId: string | null, orderedIds: string[]): Promise<void> {
  if (new Set(orderedIds).size !== orderedIds.length) throw new DomainError("INVALID", "รายการซ้ำ");
  await prisma.$transaction(async (tx) => {
    const current = await tx.menuItem.findMany({ where: { boothId }, orderBy: [{ sort: "asc" }, { name: "asc" }, { id: "asc" }], select: { id: true } });
    const inMenu = new Set(current.map((c) => c.id));
    if (orderedIds.some((id) => !inMenu.has(id))) throw new DomainError("INVALID", "มีเมนูที่ไม่อยู่ในรายการนี้ (อาจถูกลบไปแล้ว) โหลดหน้าใหม่แล้วลองอีกครั้ง");
    const moving = new Set(orderedIds);
    let next = 0;
    const full = current.map((c) => (moving.has(c.id) ? orderedIds[next++] : c.id));
    for (let i = 0; i < full.length; i++) await tx.menuItem.updateMany({ where: { id: full[i], boothId }, data: { sort: i + 1 } });
  });
}

export async function deleteItem(id: string) {
  // Past orders keep their own name/price snapshot, so deleting is safe.
  await prisma.menuItem.delete({ where: { id } });
}

/** Restock (+n) or set the counted number, with a movement row for the history. */
/** RESTOCK adds, ADJUST sets the counted number, TAKE removes `value` from whatever is in the database right now (never below 0; booked as ADJUST). */
export async function changeStock(menuItemId: string, mode: "RESTOCK" | "ADJUST" | "TAKE", value: number, note?: string) {
  if (!Number.isInteger(value) || value < 0 || value > 100000) throw new DomainError("BAD_QTY", "จำนวนไม่ถูกต้อง");
  await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ stock: number; trackStock: boolean }[]>`SELECT stock, "trackStock" FROM "MenuItem" WHERE id = ${menuItemId} FOR UPDATE`;
    if (rows.length === 0) throw new DomainError("NOT_FOUND", "ไม่พบเมนู");
    const next = mode === "RESTOCK" ? rows[0].stock + value : mode === "TAKE" ? Math.max(0, rows[0].stock - value) : value;
    const delta = next - rows[0].stock;
    if (delta === 0) return;
    await tx.menuItem.update({ where: { id: menuItemId }, data: { stock: next, trackStock: true } });
    await tx.stockMovement.create({
      data: { menuItemId, reason: mode === "TAKE" ? "ADJUST" : mode, delta, balance: next, note: note?.trim().slice(0, 120) || null },
    });
  });
}

export type Area = "shop" | "event";
/** Prisma filter for "this area's menu items / orders": shop = no booth, event = any booth. */
export const areaBooth = (area: Area) => (area === "shop" ? { boothId: null } : { boothId: { not: null } });

/** `area`: shop = the restaurant's own menu, event = items that belong to a booth. */
export async function stockOverview(area: Area) {
  const items = await prisma.menuItem.findMany({
    where: { trackStock: true, ...areaBooth(area) },
    orderBy: [{ stock: "asc" }, { name: "asc" }],
    select: { id: true, name: true, stock: true, active: true, imageUrl: true, icon: true, booth: { select: { name: true } } },
  });
  // History: the newest 8 entries of EACH item in one query (a quiet item never loses its entries to busy ones).
  const ids = items.map((i) => i.id);
  const movements = ids.length === 0 ? [] : (await prisma.$queryRaw<{ id: string; menuItemId: string; reason: StockReason; delta: number; balance: number; note: string | null; createdAt: Date }[]>`
    SELECT id, "menuItemId", reason::text AS reason, delta, balance, note, "createdAt" FROM (
      SELECT *, row_number() OVER (PARTITION BY "menuItemId" ORDER BY "createdAt" DESC, id DESC) AS rn
      FROM "StockMovement" WHERE "menuItemId" IN (${Prisma.join(ids)})
    ) t WHERE rn <= 8 ORDER BY "createdAt" DESC`);
  return { items, movements };
}

/** Tracked items that are low or sold out, emptiest first. `boothId` narrows it to one booth. */
export async function lowStockItems(area: Area, boothId?: string) {
  const rows = await prisma.menuItem.findMany({
    where: { trackStock: true, active: true, stock: { lte: LOW_STOCK }, ...(boothId ? { boothId } : areaBooth(area)) },
    orderBy: [{ stock: "asc" }, { name: "asc" }],
    select: { id: true, name: true, stock: true, booth: { select: { name: true } } },
  });
  return rows.map((r) => ({ id: r.id, name: r.name, stock: r.stock, where: r.booth?.name ?? null }));
}

/** Short URL-safe token for table QR codes. 12 bytes = 96 bits: not guessable. */
export function newToken(): string {
  return randomBytes(12).toString("base64url");
}

export async function listTables() {
  const tables = await prisma.table.findMany({
    orderBy: [{ sort: "asc" }, { name: "asc" }],
    select: { id: true, name: true, orders: { where: { status: "OPEN" }, select: { id: true }, take: 1 }, sessions: { where: { closedAt: null }, select: { id: true }, take: 1 } },
  });
  return tables.map((t) => ({ id: t.id, name: t.name, openOrderId: t.orders[0]?.id ?? null, opened: t.sessions.length > 0 }));
}

export async function createTable(name: string) {
  const last = await prisma.table.aggregate({ _max: { sort: true } });
  await prisma.table.create({ data: { name, token: newToken(), sort: (last._max.sort ?? 0) + 1 } });
}

export async function renameTable(id: string, name: string) {
  await prisma.table.update({ where: { id }, data: { name } });
}

export async function deleteTable(id: string) {
  const open = await prisma.order.count({ where: { tableId: id, status: "OPEN" } });
  if (open > 0) throw new DomainError("INVALID", "โต๊ะนี้ยังมีบิลค้างอยู่ คิดเงินหรือยกเลิกก่อน");
  if ((await prisma.tableSession.count({ where: { tableId: id, closedAt: null } })) > 0) throw new DomainError("INVALID", "โต๊ะนี้ยังเปิดอยู่ ปิดโต๊ะที่หน้าผังโต๊ะก่อน");
  await prisma.table.delete({ where: { id } });
}

export async function updateShop(data: {
  name: string; serviceBp: number; promptPayId: string | null; receiptFooter: string | null;
}) {
  await prisma.shop.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
}

/* ---------------- booths ---------------- */

export async function listBooths(opts: { activeOnly?: boolean } = {}) {
  return prisma.booth.findMany({
    where: opts.activeOnly ? { active: true } : undefined,
    orderBy: [{ sort: "asc" }, { name: "asc" }],
    select: { id: true, name: true, prefix: true, active: true, _count: { select: { items: true } } },
  });
}

export async function saveBooth(id: string | null, data: { name: string; prefix: string; active: boolean }) {
  if (id) {
    await prisma.booth.update({ where: { id }, data });
    return;
  }
  const last = await prisma.booth.aggregate({ _max: { sort: true } });
  await prisma.booth.create({ data: { ...data, sort: (last._max.sort ?? 0) + 1 } });
}

/** A booth that has sold anything is only closed, never deleted - its bills stay on the books. */
export async function deleteBooth(id: string) {
  const used = await prisma.order.count({ where: { boothId: id } });
  if (used > 0) throw new DomainError("INVALID", "บูธนี้มีบิลแล้ว ลบไม่ได้ ให้ปิดสวิตช์เปิดใช้แทน");
  await prisma.booth.delete({ where: { id } });
}
