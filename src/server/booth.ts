import "server-only";
import { readOptions } from "@/lib/options";
import { prisma } from "./db";
import { dayStart, todayInShop } from "./reports";

/**
 * Cheap "did anything change at this booth?" fingerprint for polling. Stock is
 * part of it because a restock (or another device's sale) changes what can be
 * sold without touching this booth's orders.
 */
export async function boothVersion(boothId: string): Promise<string> {
  const [o, n, st, booth] = await Promise.all([
    prisma.order.aggregate({ where: { boothId }, _max: { updatedAt: true } }),
    prisma.order.count({ where: { boothId } }),
    prisma.menuItem.aggregate({ where: { boothId, active: true }, _sum: { stock: true }, _count: true }),
    prisma.booth.findUnique({ where: { id: boothId }, select: { active: true, name: true, prefix: true } }),
  ]);
  return [o._max.updatedAt?.getTime() ?? 0, n, st._sum.stock ?? 0, st._count, booth?.active ? 1 : 0, booth?.name, booth?.prefix].join(".");
}

export async function boothData(boothId: string) {
  const booth = await prisma.booth.findUnique({ where: { id: boothId }, select: { id: true, name: true, prefix: true, active: true } });
  if (!booth) return null;
  const since = dayStart(todayInShop());

  const queueDay = todayInShop();
  const [items, recent, byMethod, lastQueue] = await Promise.all([
    prisma.menuItem.findMany({
      where: { boothId, active: true },
      orderBy: [{ sort: "asc" }, { name: "asc" }],
      select: { id: true, name: true, price: true, imageUrl: true, trackStock: true, stock: true, options: true, category: { select: { id: true, name: true } } },
    }),
    prisma.order.findMany({
      where: { boothId, status: "PAID", paidAt: { gte: since } },
      orderBy: { paidAt: "desc" },
      take: 15,
      select: {
        id: true, queueNo: true, total: true, payMethod: true, paidAt: true,
        items: { where: { status: { not: "CANCELLED" } }, select: { name: true, qty: true, note: true } },
      },
    }),
    prisma.order.groupBy({ by: ["payMethod"], where: { boothId, status: "PAID", paidAt: { gte: since } }, _sum: { total: true }, _count: true }),
    prisma.order.aggregate({ where: { boothId, queueDay }, _max: { queueNo: true } }),
  ]);

  const categories = new Map<string, string>();
  for (const i of items) if (i.category) categories.set(i.category.id, i.category.name);
  const bills = byMethod.reduce((s, m) => s + m._count, 0);
  const total = byMethod.reduce((s, m) => s + (m._sum.total ?? 0), 0);

  return {
    booth,
    categories: [...categories].map(([id, name]) => ({ id, name })),
    items: items.map((i) => ({ id: i.id, name: i.name, price: i.price, imageUrl: i.imageUrl, trackStock: i.trackStock, stock: i.stock, options: readOptions(i.options), categoryId: i.category?.id ?? null })),
    recent: recent.map((o) => ({
      id: o.id,
      label: `${booth.prefix}${o.queueNo ?? ""}`,
      total: o.total ?? 0,
      method: o.payMethod,
      paidAt: (o.paidAt ?? new Date()).toISOString(),
      summary: o.items.map((i) => `${i.name}${i.note ? ` (${i.note})` : ""}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", "),
    })),
    nextQueue: `${booth.prefix}${(lastQueue._max.queueNo ?? 0) + 1}`,
    today: { bills, total, cash: byMethod.find((m) => m.payMethod === "CASH")?._sum.total ?? 0 },
  };
}
export type BoothData = NonNullable<Awaited<ReturnType<typeof boothData>>>;
