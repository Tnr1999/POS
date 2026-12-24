import "server-only";
import { readOptions } from "@/lib/options";
import { prisma } from "./db";
import { dayStart, todayInShop } from "./reports";
import { getShop } from "./shop";

/**
 * Cheap "did anything change at this booth?" fingerprint for polling. Stock is
 * part of it because a restock (or another device's sale) changes what can be
 * sold without touching this booth's orders.
 */
export async function boothVersion(boothId: string): Promise<string> {
  const [o, n, st, booth, menu] = await Promise.all([
    prisma.order.aggregate({ where: { boothId }, _max: { updatedAt: true } }),
    prisma.order.count({ where: { boothId } }),
    prisma.menuItem.aggregate({ where: { boothId, active: true }, _sum: { stock: true }, _count: true }),
    prisma.booth.findUnique({ where: { id: boothId }, select: { active: true, name: true, prefix: true } }),
    menuHash(boothId),
  ]);
  // The menu fingerprint is always the LAST part: the route reads it back to tell "only sales changed" from "the menu changed".
  return [o._max.updatedAt?.getTime() ?? 0, n, st._sum.stock ?? 0, st._count, booth?.active ? 1 : 0, booth?.name, booth?.prefix, menu].join(".");
}

/** Fingerprint of everything on the menu screen EXCEPT stock (name, price, photo, icon, options, order, category), so an edit reaches every device. */
async function menuHash(boothId: string): Promise<string> {
  const r = await prisma.$queryRaw<{ h: string }[]>`
    SELECT md5(COALESCE(string_agg(concat_ws('|', m.id, m.name, m.price, m."imageUrl", m.options::text, m.sort, m."trackStock", c.id, c.name, COALESCE(m.icon, '-'), COALESCE(c.icon, '-')), ';' ORDER BY m.id), '')) AS h
    FROM "MenuItem" m LEFT JOIN "Category" c ON c.id = m."categoryId" WHERE m."boothId" = ${boothId} AND m.active`;
  return r[0]?.h ?? "";
}

export const menuPartOf = (v: string | null) => (v ? v.slice(v.lastIndexOf(".") + 1) : "");

/** The part of the screen that changes with every sale: today's bills, the queue number, the latest bills. */
async function salesPart(booth: { id: string; prefix: string }) {
  const boothId = booth.id;
  const since = dayStart(todayInShop());
  const queueDay = todayInShop();
  const [recent, all, cash, lastQueue, voided] = await Promise.all([
    prisma.order.findMany({
      where: { boothId, status: "PAID", paidAt: { gte: since } },
      orderBy: { paidAt: "desc" },
      take: 15,
      select: {
        id: true, queueNo: true, total: true, payMethod: true, paidAt: true, payments: { select: { method: true } },
        items: { where: { status: { not: "CANCELLED" } }, select: { name: true, qty: true, note: true } },
      },
    }),
    prisma.order.aggregate({ where: { boothId, status: "PAID", paidAt: { gte: since } }, _sum: { total: true }, _count: true }),
    prisma.payment.aggregate({ where: { method: "CASH", order: { boothId, status: "PAID", paidAt: { gte: since } } }, _sum: { amount: true } }),
    prisma.order.aggregate({ where: { boothId, queueDay }, _max: { queueNo: true } }),
    // read-only: today's cancelled bills, shown struck through in the bills list
    prisma.order.findMany({
      where: { boothId, status: "CANCELLED", paidAt: { gte: since } },
      orderBy: { paidAt: "desc" },
      take: 20,
      select: { id: true, queueNo: true, total: true, payMethod: true, paidAt: true, payments: { select: { method: true } }, items: { select: { name: true, qty: true, note: true } } },
    }),
  ]);

  const bills = all._count;
  const total = all._sum.total ?? 0;

  return {
    recent: recent.map((o) => ({
      id: o.id,
      label: `${booth.prefix}${o.queueNo ?? ""}`,
      total: o.total ?? 0,
      method: o.payments.length > 1 ? ("SPLIT" as const) : o.payMethod,
      paidAt: (o.paidAt ?? new Date()).toISOString(),
      summary: o.items.map((i) => `${i.name}${i.note ? ` (${i.note})` : ""}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", "),
    })),
    voided: voided.map((o) => ({
      id: o.id,
      label: `${booth.prefix}${o.queueNo ?? ""}`,
      total: o.total ?? 0,
      method: o.payments.length > 1 ? ("SPLIT" as const) : o.payMethod,
      paidAt: (o.paidAt ?? new Date()).toISOString(),
      summary: o.items.map((i) => `${i.name}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", "),
    })),
    nextQueue: `${booth.prefix}${(lastQueue._max.queueNo ?? 0) + 1}`,
    today: { bills, total, cash: cash._sum.amount ?? 0 },
  };
}

const boothRow = (boothId: string) => prisma.booth.findUnique({ where: { id: boothId }, select: { id: true, name: true, prefix: true, active: true } });

export async function boothData(boothId: string) {
  const booth = await boothRow(boothId);
  if (!booth) return null;
  const [items, sales] = await Promise.all([
    prisma.menuItem.findMany({
      where: { boothId, active: true },
      orderBy: [{ sort: "asc" }, { name: "asc" }],
      select: { id: true, name: true, price: true, imageUrl: true, icon: true, trackStock: true, stock: true, options: true, category: { select: { id: true, name: true, icon: true } } },
    }),
    salesPart(booth),
  ]);
  const categories = new Map<string, { name: string; icon: string | null }>();
  for (const i of items) if (i.category) categories.set(i.category.id, { name: i.category.name, icon: i.category.icon });
  return {
    booth,
    categories: [...categories].map(([id, c]) => ({ id, name: c.name, icon: c.icon })),
    items: items.map((i) => ({ id: i.id, name: i.name, price: i.price, imageUrl: i.imageUrl, icon: i.icon, trackStock: i.trackStock, stock: i.stock, options: readOptions(i.options), categoryId: i.category?.id ?? null })),
    ...sales,
  };
}
export type BoothData = NonNullable<Awaited<ReturnType<typeof boothData>>>;

/**
 * The polling answer. A device that already holds this menu (`menuSame`) gets no menu at all - only each item's
 * stock and the sales part - so a busy booth stops re-sending photos' URLs and option lists on every sale.
 */
export async function boothDataSlim(boothId: string, menuSame: boolean) {
  if (!menuSame) {
    const d = await boothData(boothId);
    return d && { ...d, menuSame: false as const, stock: undefined };
  }
  const booth = await boothRow(boothId);
  if (!booth) return null;
  const [stock, sales] = await Promise.all([
    prisma.menuItem.findMany({ where: { boothId, active: true }, select: { id: true, stock: true } }),
    salesPart(booth),
  ]);
  return { booth, categories: [], items: [], ...sales, menuSame: true as const, stock: Object.fromEntries(stock.map((i) => [i.id, i.stock])) };
}

/** Read only: older bills of today for the bills list (the live feed carries only the latest 15). `before` = paidAt of the last bill shown; `queue` = a queue number to look up. */
export async function boothBillsMore(boothId: string, before: Date | null, queue: number | null) {
  const booth = await boothRow(boothId);
  if (!booth) return [];
  const since = dayStart(todayInShop());
  const rows = await prisma.order.findMany({
    where: { boothId, status: "PAID", paidAt: { gte: since, ...(before && !queue ? { lt: before } : {}) }, ...(queue ? { queueNo: queue } : {}) },
    orderBy: { paidAt: "desc" },
    take: 30,
    select: {
      id: true, queueNo: true, total: true, payMethod: true, paidAt: true, payments: { select: { method: true } },
      items: { where: { status: { not: "CANCELLED" } }, select: { name: true, qty: true, note: true } },
    },
  });
  return rows.map((o) => ({
    id: o.id,
    label: `${booth.prefix}${o.queueNo ?? ""}`,
    total: o.total ?? 0,
    method: o.payments.length > 1 ? ("SPLIT" as const) : o.payMethod,
    paidAt: (o.paidAt ?? new Date()).toISOString(),
    summary: o.items.map((i) => `${i.name}${i.note ? ` (${i.note})` : ""}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", "),
  }));
}

export type BoothReceipt = {
  boothName: string; footer: string; no: number; queueLabel: string; paidAt: string;
  items: { name: string; note: string | null; qty: number; price: number }[];
  subtotal: number; discount: number; service: number; serviceBp: number; total: number;
  pays: { method: string; amount: number; received: number }[]; payMethod: string | null; received: number; change: number;
};

/** Read only: one paid booth bill exactly as it was saved (the same fields the receipt page prints), for drawing the bill to print. */
export async function boothReceipt(orderId: string): Promise<BoothReceipt | null> {
  const [o, shop] = await Promise.all([
    prisma.order.findUnique({
      where: { id: orderId },
      select: {
        no: true, status: true, paidAt: true, createdAt: true, queueNo: true, subtotal: true, discount: true, serviceAmount: true, serviceBp: true, total: true, payMethod: true, received: true, change: true, boothId: true,
        booth: { select: { name: true, prefix: true } },
        items: { where: { status: { not: "CANCELLED" } }, orderBy: { createdAt: "asc" }, select: { name: true, note: true, qty: true, price: true } },
        payments: { orderBy: { createdAt: "asc" }, select: { method: true, amount: true, received: true } },
      },
    }),
    getShop(),
  ]);
  if (!o || !o.boothId || !o.booth || o.status !== "PAID") return null;
  return {
    boothName: o.booth.name, footer: shop.receiptFooter || "ขอบคุณที่อุดหนุน", no: o.no, queueLabel: `${o.booth.prefix}${o.queueNo ?? ""}`, paidAt: (o.paidAt ?? o.createdAt).toISOString(),
    items: o.items, subtotal: o.subtotal ?? 0, discount: o.discount ?? 0, service: o.serviceAmount ?? 0, serviceBp: o.serviceBp ?? 0, total: o.total ?? 0,
    pays: o.payments.map((p) => ({ method: String(p.method), amount: p.amount, received: p.received })), payMethod: o.payMethod ? String(o.payMethod) : null, received: o.received ?? o.total ?? 0, change: o.change ?? 0,
  };
}
