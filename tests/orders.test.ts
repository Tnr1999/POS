import { beforeEach, describe, expect, it } from "vitest";
import "./helpers";
import { db, reset, seedMenu } from "./helpers";

async function svc() {
  return await import("@/server/orders");
}

beforeEach(reset);

describe("placeOrder", () => {
  it("creates one order per table and appends to it", async () => {
    const { placeOrder } = await svc();
    const { rice, table } = await seedMenu();
    const a = await placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    const b = await placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty: 2 }], source: "CUSTOMER" });
    expect(b.orderId).toBe(a.orderId);
    const prisma = await db();
    expect(await prisma.order.count()).toBe(1);
    const items = await prisma.orderItem.findMany();
    expect(items.map((i) => [i.qty, i.source])).toEqual([[1, "STAFF"], [2, "CUSTOMER"]]);
  });

  it("snapshots name and price", async () => {
    const { placeOrder } = await svc();
    const { rice, table } = await seedMenu();
    await placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    const prisma = await db();
    await prisma.menuItem.update({ where: { id: rice.id }, data: { price: 9900, name: "เปลี่ยนชื่อ" } });
    const item = await prisma.orderItem.findFirstOrThrow();
    expect([item.name, item.price]).toEqual(["ข้าวกะเพรา", 6000]);
  });

  it("a retried submission is a no-op", async () => {
    const { placeOrder } = await svc();
    const { cake, table } = await seedMenu();
    const input = { tableId: table.id, lines: [{ menuItemId: cake.id, qty: 1 }], source: "CUSTOMER" as const, submissionId: "sub-1" };
    const first = await placeOrder(input);
    const second = await placeOrder(input);
    expect(first.duplicate).toBe(false);
    expect(second).toEqual({ orderId: first.orderId, duplicate: true });
    const prisma = await db();
    expect(await prisma.orderItem.count()).toBe(1);
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: cake.id } })).stock).toBe(2);
  });

  it("two simultaneous identical submissions still create one set of lines", async () => {
    const { placeOrder } = await svc();
    const { cake, table } = await seedMenu();
    const input = { tableId: table.id, lines: [{ menuItemId: cake.id, qty: 1 }], source: "CUSTOMER" as const, submissionId: "race" };
    await Promise.all([placeOrder(input), placeOrder(input), placeOrder(input)]);
    const prisma = await db();
    expect(await prisma.orderItem.count()).toBe(1);
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: cake.id } })).stock).toBe(2);
  });

  it("never oversells the last portions under concurrency", async () => {
    const { placeOrder } = await svc();
    const { cake } = await seedMenu(); // stock 3
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => placeOrder({ lines: [{ menuItemId: cake.id, qty: 1 }], source: "CUSTOMER" })),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    const rejected = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(rejected.every((r) => r.reason?.code === "SOLD_OUT")).toBe(true);
    const prisma = await db();
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: cake.id } })).stock).toBe(0);
  });

  it("a failed line rolls the whole order back, stock included", async () => {
    const { placeOrder } = await svc();
    const { rice, cake, table } = await seedMenu();
    await expect(
      placeOrder({
        tableId: table.id,
        source: "CUSTOMER",
        lines: [{ menuItemId: cake.id, qty: 2 }, { menuItemId: rice.id, qty: 1 }, { menuItemId: cake.id, qty: 2 }],
      }),
    ).rejects.toMatchObject({ code: "SOLD_OUT" });
    const prisma = await db();
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: cake.id } })).stock).toBe(3);
    expect(await prisma.order.count()).toBe(0);
    expect(await prisma.stockMovement.count()).toBe(0);
  });

  it("validates input", async () => {
    const { placeOrder } = await svc();
    const { rice } = await seedMenu();
    await expect(placeOrder({ lines: [], source: "STAFF" })).rejects.toMatchObject({ code: "EMPTY" });
    await expect(placeOrder({ lines: [{ menuItemId: rice.id, qty: 0 }], source: "STAFF" })).rejects.toMatchObject({ code: "BAD_QTY" });
    await expect(placeOrder({ lines: [{ menuItemId: rice.id, qty: 1.5 }], source: "STAFF" })).rejects.toMatchObject({ code: "BAD_QTY" });
    await expect(placeOrder({ lines: [{ menuItemId: "nope", qty: 1 }], source: "STAFF" })).rejects.toMatchObject({ code: "ITEM_UNAVAILABLE" });
    await expect(placeOrder({ tableId: "nope", lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" })).rejects.toMatchObject({ code: "TABLE_NOT_FOUND" });
  });

  it("refuses inactive menu items", async () => {
    const { placeOrder } = await svc();
    const { rice } = await seedMenu();
    const prisma = await db();
    await prisma.menuItem.update({ where: { id: rice.id }, data: { active: false } });
    await expect(placeOrder({ lines: [{ menuItemId: rice.id, qty: 1 }], source: "CUSTOMER" })).rejects.toMatchObject({ code: "ITEM_UNAVAILABLE" });
  });

  it("concurrent orders on a fresh table still make a single open order", async () => {
    const { placeOrder } = await svc();
    const { rice, table } = await seedMenu();
    await Promise.all(
      Array.from({ length: 6 }, (_, i) => placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty: 1 }], source: "CUSTOMER", submissionId: "c" + i })),
    );
    const prisma = await db();
    expect(await prisma.order.count({ where: { tableId: table.id, status: "OPEN" } })).toBe(1);
    expect(await prisma.orderItem.count()).toBe(6);
  });

  it("refuses to add to a closed order", async () => {
    const { placeOrder, payOrder } = await svc();
    const { rice } = await seedMenu();
    const { orderId } = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    await payOrder(orderId, { method: "CASH", received: 6000 });
    await expect(placeOrder({ orderId, lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" })).rejects.toMatchObject({ code: "ORDER_CLOSED" });
  });

  it("after payment the table starts a fresh order", async () => {
    const { placeOrder, payOrder } = await svc();
    const { rice, table } = await seedMenu();
    const first = await placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    await payOrder(first.orderId, { method: "CASH", received: 6000 });
    const second = await placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty: 1 }], source: "CUSTOMER" });
    expect(second.orderId).not.toBe(first.orderId);
  });
});

describe("item status", () => {
  it("steps forward once even if tapped twice", async () => {
    const { placeOrder, stepItem } = await svc();
    const { rice } = await seedMenu();
    const { orderId } = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    const prisma = await db();
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId } });
    const results = await Promise.all([stepItem(item.id, "PENDING"), stepItem(item.id, "PENDING")]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect((await prisma.orderItem.findUniqueOrThrow({ where: { id: item.id } })).status).toBe("PREPARING");
  });

  it("can step back after a mis-tap, but not past the start", async () => {
    const { placeOrder, stepItem } = await svc();
    const { rice } = await seedMenu();
    const { orderId } = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    const prisma = await db();
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId } });
    await stepItem(item.id, "PENDING");
    expect(await stepItem(item.id, "PREPARING", "back")).toBe(true);
    expect(await stepItem(item.id, "PENDING", "back")).toBe(false);
  });
});

describe("ready to serve", () => {
  async function oneItem() {
    const { placeOrder } = await svc();
    const { rice } = await seedMenu();
    const { orderId } = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    const prisma = await db();
    return { prisma, orderId, item: await prisma.orderItem.findFirstOrThrow({ where: { orderId } }) };
  }

  it("goes PENDING -> PREPARING -> READY -> SERVED one step at a time, and back", async () => {
    const { stepItem } = await svc();
    const { prisma, item } = await oneItem();
    const status = async () => (await prisma.orderItem.findUniqueOrThrow({ where: { id: item.id } })).status;
    expect(await stepItem(item.id, "PENDING")).toBe(true);
    expect(await stepItem(item.id, "PREPARING")).toBe(true);
    expect(await status()).toBe("READY");
    expect(await stepItem(item.id, "PREPARING")).toBe(false); // stale tap: it already moved on
    expect(await stepItem(item.id, "READY")).toBe(true);
    expect(await status()).toBe("SERVED");
    expect(await stepItem(item.id, "SERVED")).toBe(false);
    expect(await stepItem(item.id, "SERVED", "back")).toBe(true);
    expect(await status()).toBe("READY");
    expect(await stepItem(item.id, "READY", "back")).toBe(true);
    expect(await status()).toBe("PREPARING");
  });

  it("a ready (not yet served) line can still be cancelled", async () => {
    const { stepItem, cancelItem } = await svc();
    const { item } = await oneItem();
    await stepItem(item.id, "PENDING");
    await stepItem(item.id, "PREPARING");
    expect(await cancelItem(item.id)).toBe(true);
  });

  it("stays on the kitchen board until served", async () => {
    const { stepItem } = await svc();
    const { kitchenData } = await import("@/server/live");
    const { item } = await oneItem();
    await stepItem(item.id, "PENDING");
    await stepItem(item.id, "PREPARING");
    expect((await kitchenData()).items.map((i) => i.status)).toEqual(["READY"]);
    await stepItem(item.id, "READY");
    expect((await kitchenData()).items).toHaveLength(0);
  });
});

describe("stations", () => {
  it("an item's own station wins, else its category's, else the kitchen", async () => {
    const { placeOrder } = await svc();
    const { kitchenData, boardData } = await import("@/server/live");
    const prisma = await db();
    const food = await prisma.category.create({ data: { name: "อาหาร" } }); // default KITCHEN
    const drinks = await prisma.category.create({ data: { name: "เครื่องดื่ม", station: "BAR" } });
    const a = await prisma.menuItem.create({ data: { name: "ผัดไทย", price: 6000, categoryId: food.id } });
    const b = await prisma.menuItem.create({ data: { name: "ชาเย็น", price: 4000, categoryId: drinks.id } });
    const c = await prisma.menuItem.create({ data: { name: "ซุปเย็น", price: 5000, categoryId: drinks.id, station: "KITCHEN" } });
    const d = await prisma.menuItem.create({ data: { name: "ไม่มีหมวด", price: 1000 } });
    const e = await prisma.menuItem.create({ data: { name: "น้ำปั่นไม่มีหมวด", price: 3000, station: "BAR" } });
    await placeOrder({ lines: [a, b, c, d, e].map((m) => ({ menuItemId: m.id, qty: 1 })), source: "STAFF" });
    const byName = Object.fromEntries((await kitchenData()).items.map((i) => [i.name, i.station]));
    expect(byName).toEqual({ ผัดไทย: "KITCHEN", ชาเย็น: "BAR", ซุปเย็น: "KITCHEN", ไม่มีหมวด: "KITCHEN", น้ำปั่นไม่มีหมวด: "BAR" });
    expect((await boardData()).orders[0].items.map((i) => i.station).sort()).toEqual(["BAR", "BAR", "KITCHEN", "KITCHEN", "KITCHEN"]);
  });

  it("a deleted menu item's old lines fall back to the kitchen", async () => {
    const { placeOrder } = await svc();
    const { kitchenData } = await import("@/server/live");
    const prisma = await db();
    const bar = await prisma.menuItem.create({ data: { name: "ชา", price: 4000, station: "BAR" } });
    await placeOrder({ lines: [{ menuItemId: bar.id, qty: 1 }], source: "STAFF" });
    await prisma.menuItem.delete({ where: { id: bar.id } });
    expect((await kitchenData()).items[0].station).toBe("KITCHEN");
  });
});

describe("cancel", () => {
  it("cancelling a line returns its stock once", async () => {
    const { placeOrder, cancelItem } = await svc();
    const { cake } = await seedMenu();
    const { orderId } = await placeOrder({ lines: [{ menuItemId: cake.id, qty: 2 }], source: "STAFF" });
    const prisma = await db();
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId } });
    expect(await cancelItem(item.id)).toBe(true);
    expect(await cancelItem(item.id)).toBe(false);
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: cake.id } })).stock).toBe(3);
  });

  it("a served line can't be cancelled", async () => {
    const { placeOrder, cancelItem, stepItem } = await svc();
    const { rice } = await seedMenu();
    const { orderId } = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    const prisma = await db();
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId } });
    await stepItem(item.id, "PENDING");
    await stepItem(item.id, "PREPARING");
    await stepItem(item.id, "READY");
    expect(await cancelItem(item.id)).toBe(false);
  });

  it("cancelling an order restores unserved stock but not served", async () => {
    const { placeOrder, cancelOrder, stepItem } = await svc();
    const { cake } = await seedMenu();
    const { orderId } = await placeOrder({ lines: [{ menuItemId: cake.id, qty: 1 }], source: "STAFF" });
    await placeOrder({ orderId, lines: [{ menuItemId: cake.id, qty: 1 }], source: "STAFF" });
    const prisma = await db();
    const [served] = await prisma.orderItem.findMany({ where: { orderId }, orderBy: { createdAt: "asc" } });
    await stepItem(served.id, "PENDING");
    await stepItem(served.id, "PREPARING");
    await stepItem(served.id, "READY");
    expect(await cancelOrder(orderId)).toBe(true);
    expect(await cancelOrder(orderId)).toBe(false);
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: cake.id } })).stock).toBe(2); // 3 - 2 + 1
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("CANCELLED");
  });
});

describe("payOrder", () => {
  it("refuses to close when the bill changed after the screen showed its total (cash, transfer, split)", async () => {
    const { placeOrder, payOrder } = await svc();
    const { rice } = await seedMenu();
    const prisma = await db();
    const { orderId } = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" }); // 60.00 on screen
    await placeOrder({ lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF", orderId }); // customer adds one -> 120.00
    const stale = { expectedTotal: 6000 };
    await expect(payOrder(orderId, { ...stale, method: "CASH", received: 50000 })).rejects.toMatchObject({ code: "PRICE_CHANGED" });
    await expect(payOrder(orderId, { ...stale, method: "PROMPTPAY" })).rejects.toMatchObject({ code: "PRICE_CHANGED" });
    await expect(payOrder(orderId, { ...stale, payments: [{ method: "CASH", amount: 3000, received: 3000 }, { method: "PROMPTPAY", amount: 3000 }] })).rejects.toMatchObject({ code: "PRICE_CHANGED" });
    const open = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(open.status).toBe("OPEN");
    const ok = await payOrder(orderId, { expectedTotal: 12000, method: "CASH", received: 12000 });
    expect(ok.total).toBe(12000);
  });

  it("freezes totals with service charge, and records change", async () => {
    const { placeOrder, payOrder } = await svc();
    const { rice } = await seedMenu();
    const prisma = await db();
    await prisma.shop.create({ data: { id: 1, serviceBp: 1000 } });
    const { orderId } = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 2 }], source: "STAFF" }); // 120.00
    const r = await payOrder(orderId, { method: "CASH", discount: 2000, received: 20000 });
    expect([r.alreadyPaid, r.total, r.change]).toEqual([false, 11000, 9000]);
    const again = await payOrder(orderId, { method: "CASH", received: 1 });
    expect([again.alreadyPaid, again.total, again.change]).toEqual([true, 11000, 9000]); // reports what was really charged
    const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    // (12000-2000)=10000; service 1000; total 11000
    expect([o.subtotal, o.discount, o.serviceAmount, o.total]).toEqual([12000, 2000, 1000, 11000]);
    expect([o.received, o.change, o.status, o.payMethod]).toEqual([20000, 9000, "PAID", "CASH"]);
    expect(o.paidAt).toBeInstanceOf(Date);
  });

  it("later price/rate changes don't alter a paid receipt", async () => {
    const { placeOrder, payOrder } = await svc();
    const { rice } = await seedMenu();
    const { orderId } = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    await payOrder(orderId, { method: "PROMPTPAY" });
    const prisma = await db();
    await prisma.shop.update({ where: { id: 1 }, data: { serviceBp: 1000 } });
    await prisma.menuItem.update({ where: { id: rice.id }, data: { price: 99999 } });
    const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    expect([o.total, o.serviceBp, o.items[0].price]).toEqual([6000, 0, 6000]);
  });

  it("rejects short cash, accepts exact, ignores received for non-cash", async () => {
    const { placeOrder, payOrder } = await svc();
    const { rice } = await seedMenu();
    const a = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    await expect(payOrder(a.orderId, { method: "CASH", received: 5999 })).rejects.toMatchObject({ code: "UNDERPAID" });
    await expect(payOrder(a.orderId, { method: "CASH", received: -1 })).rejects.toMatchObject({ code: "BAD_AMOUNT" });
    await payOrder(a.orderId, { method: "CASH", received: 6000 });
    const b = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    await payOrder(b.orderId, { method: "PROMPTPAY", received: 1 });
    const prisma = await db();
    const o = await prisma.order.findUniqueOrThrow({ where: { id: b.orderId } });
    expect([o.received, o.change]).toEqual([6000, 0]);
  });

  it("paying twice (even simultaneously) pays once", async () => {
    const { placeOrder, payOrder } = await svc();
    const { rice } = await seedMenu();
    const { orderId } = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    const rs = await Promise.all([payOrder(orderId, { method: "CASH", received: 6000 }), payOrder(orderId, { method: "CASH", received: 6000 })]);
    expect(rs.filter((r) => r.alreadyPaid)).toHaveLength(1);
  });

  it("refuses empty, missing and cancelled orders", async () => {
    const { placeOrder, payOrder, cancelOrder } = await svc();
    const { rice } = await seedMenu();
    await expect(payOrder("missing", { method: "CASH" })).rejects.toMatchObject({ code: "ORDER_NOT_FOUND" });
    const { orderId } = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    await cancelOrder(orderId);
    await expect(payOrder(orderId, { method: "CASH" })).rejects.toMatchObject({ code: "ORDER_CLOSED" });
  });

  it("an item added concurrently with payment is either on the bill or on a new one, never lost", async () => {
    const { placeOrder, payOrder } = await svc();
    const { rice, table } = await seedMenu();
    const first = await placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    const [, added] = await Promise.all([
      payOrder(first.orderId, { method: "CASH", received: 100000 }),
      placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty: 1 }], source: "CUSTOMER" }),
    ]);
    const prisma = await db();
    const paid = await prisma.order.findUniqueOrThrow({ where: { id: first.orderId }, include: { items: true } });
    const itemsOnPaid = paid.items.length;
    // Whatever the interleaving, the bill's frozen total matches its items.
    expect(paid.total).toBe(itemsOnPaid * 6000);
    if (itemsOnPaid === 1) expect(added.orderId).not.toBe(first.orderId);
  });
});
