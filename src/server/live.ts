import "server-only";
import type { Station } from "@/generated/prisma/client";
import { prisma } from "./db";

/** The dish's own station, else its category's, else the food kitchen. Read live, so changing the menu re-routes open tickets. */
const stationSelect = { menuItem: { select: { station: true, category: { select: { station: true } } } } } as const;
type WithStation = { menuItem: { station: Station | null; category: { station: Station } | null } | null };
const stationOf = (i: WithStation): Station => i.menuItem?.station ?? i.menuItem?.category?.station ?? "KITCHEN";

/**
 * Cheap "has anything changed?" fingerprint: two index lookups and a count.
 * The staff screens poll with the last fingerprint they saw and only receive a
 * full payload when it differs - so an idle shop costs almost nothing.
 */
export async function liveVersion(): Promise<string> {
  const [o, i, open, tables] = await Promise.all([
    prisma.order.aggregate({ _max: { updatedAt: true } }),
    prisma.orderItem.aggregate({ _max: { updatedAt: true } }),
    prisma.order.count({ where: { status: "OPEN" } }),
    // A fingerprint of the table list itself, so renaming or re-ordering a table reaches every device (a few dozen rows at most).
    prisma.$queryRaw<{ h: string }[]>`SELECT md5(COALESCE(string_agg(concat_ws('|', id, name, sort), ';' ORDER BY id), '')) AS h FROM "Table"`,
  ]);
  return [o._max.updatedAt?.getTime() ?? 0, i._max.updatedAt?.getTime() ?? 0, open, tables[0]?.h ?? ""].join(".");
}

const itemSelect = {
  id: true, name: true, price: true, qty: true, note: true, status: true, source: true, createdAt: true, updatedAt: true, ...stationSelect,
} as const;

export async function boardData() {
  const [orders, tables] = await Promise.all([
    prisma.order.findMany({
      where: { status: "OPEN" },
      orderBy: { createdAt: "asc" },
      select: {
        id: true, no: true, type: true, note: true, createdAt: true, tableId: true,
        table: { select: { name: true } },
        items: { where: { status: { not: "CANCELLED" } }, orderBy: { createdAt: "asc" }, select: itemSelect },
      },
    }),
    prisma.table.findMany({ orderBy: [{ sort: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
  ]);
  return {
    tables,
    orders: orders.map((o) => ({
      id: o.id, no: o.no, type: o.type, note: o.note, tableId: o.tableId,
      tableName: o.table?.name ?? null,
      createdAt: o.createdAt.toISOString(),
      items: o.items.map(({ menuItem: _m, ...it }) => ({ ...it, station: stationOf({ menuItem: _m }), createdAt: it.createdAt.toISOString(), updatedAt: it.updatedAt.toISOString() })),
    })),
  };
}
export type BoardData = Awaited<ReturnType<typeof boardData>>;
export type BoardOrder = BoardData["orders"][number];
export type BoardItem = BoardOrder["items"][number];

/** Items the kitchen still has to deal with. Includes already-paid orders (pay-first takeaway). */
export async function kitchenData() {
  const items = await prisma.orderItem.findMany({
    where: { status: { in: ["PENDING", "PREPARING", "READY"] }, order: { status: { in: ["OPEN", "PAID"] } } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, name: true, qty: true, note: true, status: true, createdAt: true, ...stationSelect,
      order: { select: { id: true, no: true, type: true, table: { select: { name: true } } } },
    },
  });
  return {
    items: items.map((i) => ({
      id: i.id, name: i.name, qty: i.qty, note: i.note, status: i.status, station: stationOf(i),
      createdAt: i.createdAt.toISOString(),
      orderId: i.order.id, orderNo: i.order.no, type: i.order.type, tableName: i.order.table?.name ?? null,
    })),
  };
}
export type KitchenData = Awaited<ReturnType<typeof kitchenData>>;
export type KitchenItem = KitchenData["items"][number];

/**
 * Cheap fingerprint of what `customerData` would return, so a diner's phone that polls with the last one it saw
 * gets "unchanged" instead of the whole payload. Null = no such table.
 */
export async function customerVersion(token: string): Promise<string | null> {
  const table = await prisma.table.findUnique({ where: { token }, select: { id: true, name: true } });
  if (!table) return null;
  const [order, items, stock] = await Promise.all([
    prisma.order.findFirst({ where: { tableId: table.id, status: "OPEN" }, select: { id: true } }),
    prisma.orderItem.aggregate({ where: { order: { tableId: table.id, status: "OPEN" } }, _max: { updatedAt: true }, _count: true }),
    prisma.$queryRaw<{ h: string }[]>`SELECT md5(COALESCE(string_agg(id || ':' || stock, ',' ORDER BY id), '')) AS h FROM "MenuItem" WHERE active AND "trackStock"`,
  ]);
  return [table.name, order?.id ?? "-", items._max.updatedAt?.getTime() ?? 0, items._count, stock[0]?.h ?? ""].join(".");
}

/** What a customer at a table may see: their table's open bill and live stock. */
export async function customerData(token: string) {
  const table = await prisma.table.findUnique({ where: { token }, select: { id: true, name: true } });
  if (!table) return null;
  const [order, tracked] = await Promise.all([
    prisma.order.findFirst({
      where: { tableId: table.id, status: "OPEN" },
      select: {
        id: true,
        items: { where: { status: { not: "CANCELLED" } }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, price: true, qty: true, status: true, note: true, createdAt: true } },
      },
    }),
    prisma.menuItem.findMany({ where: { active: true, trackStock: true }, select: { id: true, stock: true } }),
  ]);
  return {
    table,
    order: order && { id: order.id, items: order.items.map((i) => ({ ...i, createdAt: i.createdAt.toISOString() })) },
    stock: Object.fromEntries(tracked.map((t) => [t.id, t.stock])) as Record<string, number>,
  };
}
export type CustomerData = NonNullable<Awaited<ReturnType<typeof customerData>>>;

/** Dishes the kitchen has finished that nobody has carried out yet (shop only: booths hand over at once). Drives the red count on the rail. */
export async function readyCount(): Promise<number> {
  return prisma.orderItem.count({ where: { status: "READY", order: { status: "OPEN" } } });
}
