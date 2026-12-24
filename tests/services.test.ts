import { beforeEach, describe, expect, it } from "vitest";
import { db, reset, seedMenu } from "./helpers";

beforeEach(reset);

describe("stock changes", () => {
  it("restock adds, adjust sets, each leaves a history row", async () => {
    const { changeStock } = await import("@/server/catalog");
    const { cake } = await seedMenu(); // 3
    await changeStock(cake.id, "RESTOCK", 10);
    await changeStock(cake.id, "ADJUST", 7, "นับจริง");
    const prisma = await db();
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: cake.id } })).stock).toBe(7);
    const mv = await prisma.stockMovement.findMany({ orderBy: { createdAt: "asc" } });
    expect(mv.map((m) => [m.reason, m.delta, m.balance])).toEqual([["RESTOCK", 10, 13], ["ADJUST", -6, 7]]);
  });
  it("TAKE lowers by the amount from the live number, not from a stale page, and never below 0", async () => {
    const { changeStock } = await import("@/server/catalog");
    const { cake } = await seedMenu(); // 3
    const prisma = await db();
    await prisma.menuItem.update({ where: { id: cake.id }, data: { stock: 2 } }); // 1 sold since the page loaded
    await changeStock(cake.id, "TAKE", 1);
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: cake.id } })).stock).toBe(1);
    await changeStock(cake.id, "TAKE", 5);
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: cake.id } })).stock).toBe(0);
    const mv = await prisma.stockMovement.findMany({ orderBy: { createdAt: "asc" } });
    expect(mv.map((m) => [m.reason, m.delta, m.balance])).toEqual([["ADJUST", -1, 1], ["ADJUST", -1, 0]]);
  });
  it("rejects negatives and unknown items", async () => {
    const { changeStock } = await import("@/server/catalog");
    const { cake } = await seedMenu();
    await expect(changeStock(cake.id, "ADJUST", -1)).rejects.toMatchObject({ code: "BAD_QTY" });
    await expect(changeStock("nope", "RESTOCK", 1)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("the database itself refuses negative stock", async () => {
    const { cake } = await seedMenu();
    const prisma = await db();
    await expect(prisma.menuItem.update({ where: { id: cake.id }, data: { stock: -1 } })).rejects.toBeTruthy();
  });
});

describe("tables", () => {
  it("rotating the token kills the old QR link", async () => {
    const { rotateTableToken } = await import("@/server/catalog");
    const { customerData } = await import("@/server/live");
    const { table } = await seedMenu();
    expect(await customerData("tok-table-1")).not.toBeNull();
    await rotateTableToken(table.id);
    expect(await customerData("tok-table-1")).toBeNull();
  });
  it("can't delete a table with an open bill", async () => {
    const { deleteTable } = await import("@/server/catalog");
    const { placeOrder } = await import("@/server/orders");
    const { rice, table } = await seedMenu();
    await placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    await expect(deleteTable(table.id)).rejects.toMatchObject({ code: "INVALID" });
  });
  it("the database allows only one open order per table", async () => {
    const { table } = await seedMenu();
    const prisma = await db();
    await prisma.order.create({ data: { tableId: table.id } });
    await expect(prisma.order.create({ data: { tableId: table.id } })).rejects.toBeTruthy();
    await prisma.order.create({ data: {} }); // takeaway orders are unlimited
    await prisma.order.create({ data: {} });
  });
});

describe("live data", () => {
  it("version changes when an item moves, and not otherwise", async () => {
    const { liveVersion } = await import("@/server/live");
    const { placeOrder, stepItem } = await import("@/server/orders");
    const { rice } = await seedMenu();
    const { orderId } = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    const v1 = await liveVersion();
    expect(await liveVersion()).toBe(v1);
    const prisma = await db();
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId } });
    await new Promise((r) => setTimeout(r, 5));
    await stepItem(item.id, "PENDING");
    expect(await liveVersion()).not.toBe(v1);
  });
  it("customers only see their own table and never other tables' orders", async () => {
    const { customerData } = await import("@/server/live");
    const { placeOrder } = await import("@/server/orders");
    const { rice, table } = await seedMenu();
    const prisma = await db();
    const other = await prisma.table.create({ data: { name: "โต๊ะ 2", token: "tok-2" } });
    await placeOrder({ tableId: other.id, lines: [{ menuItemId: rice.id, qty: 5 }], source: "STAFF" });
    const mine = await customerData("tok-table-1");
    expect(mine?.table.id).toBe(table.id);
    expect(mine?.order).toBeNull();
  });
  it("kitchen still sees unserved items of a pay-first order", async () => {
    const { kitchenData } = await import("@/server/live");
    const { placeOrder, payOrder } = await import("@/server/orders");
    const { rice } = await seedMenu();
    const { orderId } = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    await payOrder(orderId, { method: "CASH", received: 6000 });
    expect((await kitchenData()).items).toHaveLength(1);
  });
});

describe("sales report", () => {
  it("sums only paid orders inside the shop-local day range", async () => {
    const { salesReport, todayInShop } = await import("@/server/reports");
    const { placeOrder, payOrder, cancelOrder } = await import("@/server/orders");
    const { rice } = await seedMenu();
    const a = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 2 }], source: "STAFF" });
    await payOrder(a.orderId, { method: "CASH", received: 12000 });
    const b = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 1 }], source: "STAFF" });
    await payOrder(b.orderId, { method: "PROMPTPAY" });
    const c = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 9 }], source: "STAFF" });
    await cancelOrder(c.orderId);
    await placeOrder({ lines: [{ menuItemId: rice.id, qty: 9 }], source: "STAFF" }); // still open

    const today = todayInShop();
    const r = await salesReport(today, today);
    expect([r.bills, r.total, r.average]).toEqual([2, 18000, 9000]);
    expect(r.byMethod.map((m) => [m.method, m.total]).sort()).toEqual([["CASH", 12000], ["PROMPTPAY", 6000]]);
    expect(r.top[0]).toMatchObject({ name: "ข้าวกะเพรา", qty: 3, revenue: 18000 });
    expect(r.singleDay).toBe(true);
    expect(r.series.reduce((s, x) => s + x.total, 0)).toBe(18000);

    const past = await salesReport("2000-01-01", "2000-01-31");
    expect([past.bills, past.total, past.top.length]).toEqual([0, 0, 0]);
  });
  it("day boundaries follow Bangkok time, not UTC", async () => {
    const { dayStart, addDays } = await import("@/server/reports");
    expect(dayStart("2026-03-05").toISOString()).toBe("2026-03-04T19:00:00.000Z"); // 02:00 shop time
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("QR page that shows a bill which is closed now", () => {
  it("is refused (ORDER_CLOSED), nothing is added to the next party's bill", async () => {
    const { placeOrder, payOrder } = await import("@/server/orders");
    const { rice, table } = await seedMenu();
    const line = [{ menuItemId: rice.id, qty: 1 }];
    const first = await placeOrder({ tableId: table.id, lines: line, source: "CUSTOMER", submissionId: "first-sub-0001" });
    // the bill the page saw is still the open one: fine
    await placeOrder({ tableId: table.id, lines: line, source: "CUSTOMER", submissionId: "first-sub-0002", expectOpenOrderId: first.orderId });
    await payOrder(first.orderId, { method: "CASH", received: 100000 });
    // a new party sits down and starts its own bill
    const next = await placeOrder({ tableId: table.id, lines: line, source: "STAFF", submissionId: "next-sub-0001" });
    expect(next.orderId).not.toBe(first.orderId);
    // the old phone (still showing the first bill) sends: refused, and the new bill is untouched
    await expect(placeOrder({ tableId: table.id, lines: line, source: "CUSTOMER", submissionId: "stale-sub-0001", expectOpenOrderId: first.orderId })).rejects.toMatchObject({ code: "ORDER_CLOSED" });
    const prisma = await db();
    expect(await prisma.orderItem.count({ where: { orderId: next.orderId } })).toBe(1);
    // closed and no new bill yet: also refused; a page that showed no bill may start one
    await payOrder(next.orderId, { method: "CASH", received: 100000 });
    await expect(placeOrder({ tableId: table.id, lines: line, source: "CUSTOMER", submissionId: "stale-sub-0002", expectOpenOrderId: next.orderId })).rejects.toMatchObject({ code: "ORDER_CLOSED" });
    const fresh = await placeOrder({ tableId: table.id, lines: line, source: "CUSTOMER", submissionId: "fresh-sub-0001" });
    expect(fresh.orderId).not.toBe(next.orderId);
  });
});
