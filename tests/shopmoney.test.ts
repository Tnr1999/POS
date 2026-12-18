import { beforeEach, describe, expect, it } from "vitest";
import { db, reset, seedBooths, seedMenu } from "./helpers";

beforeEach(reset);
const svc = () => import("@/server/orders");
let n = 0;
const sid = () => `m-${++n}-${Math.random().toString(36).slice(2)}`;

async function openBill(qty = 2) {
  const { placeOrder } = await svc();
  const { rice, table } = await seedMenu(); // rice ฿60
  const r = await placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty }], source: "STAFF", submissionId: sid() });
  return { orderId: r.orderId, table, rice };
}

describe("paying with more than one method", () => {
  it("stores one payment per method, adds up to the bill, and works out change on the cash part", async () => {
    const { payOrder } = await svc();
    const { orderId } = await openBill(); // ฿120
    const r = await payOrder(orderId, { payments: [{ method: "CASH", amount: 7000, received: 10000 }, { method: "PROMPTPAY", amount: 5000 }] });
    expect(r.total).toBe(12000);
    expect(r.change).toBe(3000);
    const prisma = await db();
    const pays = await prisma.payment.findMany({ where: { orderId }, orderBy: { method: "asc" } });
    expect(pays.map((p) => [p.method, p.amount, p.received])).toEqual([["CASH", 7000, 10000], ["PROMPTPAY", 5000, 5000]]);
    const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect([o.status, o.payMethod, o.received, o.change]).toEqual(["PAID", "CASH", 15000, 3000]);
  });

  it("rejects amounts that do not add up, duplicate methods, and short cash - leaving the bill open", async () => {
    const { payOrder } = await svc();
    const { orderId } = await openBill();
    await expect(payOrder(orderId, { payments: [{ method: "CASH", amount: 5000 }, { method: "PROMPTPAY", amount: 5000 }] })).rejects.toThrow();
    await expect(payOrder(orderId, { payments: [{ method: "CASH", amount: 6000 }, { method: "CASH", amount: 6000 }] })).rejects.toThrow();
    await expect(payOrder(orderId, { payments: [{ method: "CASH", amount: 7000, received: 6000 }, { method: "PROMPTPAY", amount: 5000 }] })).rejects.toThrow();
    const prisma = await db();
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("OPEN");
    expect(await prisma.payment.count()).toBe(0);
  });

  it("a normal single payment still records one payment row, and paying twice is a no-op", async () => {
    const { payOrder } = await svc();
    const { orderId } = await openBill();
    await payOrder(orderId, { method: "CASH", received: 20000 });
    const again = await payOrder(orderId, { method: "CASH", received: 20000 });
    expect(again.alreadyPaid).toBe(true);
    const prisma = await db();
    expect(await prisma.payment.count({ where: { orderId } })).toBe(1);
  });

  it("report and cash drawer read money by method from the payments (split counted in both)", async () => {
    const { payOrder } = await svc();
    const { salesReport, todayInShop } = await import("@/server/reports");
    const { shopCashSales } = await import("@/server/closing");
    const { orderId } = await openBill();
    await payOrder(orderId, { payments: [{ method: "CASH", amount: 7000 }, { method: "PROMPTPAY", amount: 5000 }] });
    const day = todayInShop();
    const r = await salesReport(day, day, undefined, "shop");
    expect(r.bills).toBe(1);
    expect(Object.fromEntries(r.byMethod.map((m) => [m.method, m.total]))).toEqual({ CASH: 7000, PROMPTPAY: 5000 });
    expect(await shopCashSales(day)).toBe(7000);
  });

  it("a booth can sell with a split payment too", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    const r = await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], payments: [{ method: "CASH", amount: 3000 }, { method: "PROMPTPAY", amount: 5000 }], submissionId: sid() });
    expect(r.total).toBe(8000);
    const { boothCashSales } = await import("@/server/closing");
    const { todayInShop } = await import("@/server/reports");
    expect(await boothCashSales(beerBooth.id, todayInShop())).toBe(3000);
  });
});

describe("shop close and refund", () => {
  it("works out the expected drawer from cash only and keeps a row per count", async () => {
    const { payOrder } = await svc();
    const { saveShopClose, recentShopCloses } = await import("@/server/closing");
    const { orderId } = await openBill();
    await payOrder(orderId, { payments: [{ method: "CASH", amount: 7000 }, { method: "PROMPTPAY", amount: 5000 }] });
    const c = await saveShopClose({ float: 50000, counted: 56500, staffName: "ก้อย" });
    expect([c.cashSales, c.expected, c.diff]).toEqual([7000, 57000, -500]);
    expect((await recentShopCloses()).length).toBe(1);
    await expect(saveShopClose({ float: -1, counted: 0 })).rejects.toThrow();
  });

  it("refunds a paid restaurant bill: needs a reason, drops out of totals, is audited, booth bills are refused", async () => {
    const { payOrder, refundShopOrder, boothSale } = await svc();
    const { salesReport, todayInShop } = await import("@/server/reports");
    const { auditBetween } = await import("@/server/audit");
    const { orderId } = await openBill();
    await payOrder(orderId, { method: "CASH" });
    await expect(refundShopOrder({ orderId, reason: "  " })).rejects.toThrow();
    expect(await refundShopOrder({ orderId, reason: "ลูกค้าไม่รับ", by: { id: null, name: "เจ้าของ" } })).toBe(true);
    expect(await refundShopOrder({ orderId, reason: "ซ้ำ" })).toBe(false); // already cancelled
    const day = todayInShop();
    expect((await salesReport(day, day, undefined, "shop")).total).toBe(0);
    const log = await auditBetween(day, day, undefined, "shop");
    expect(log.map((a) => [a.action, a.staffName, a.amount, a.reason])).toEqual([["REFUND", "เจ้าของ", 12000, "ลูกค้าไม่รับ"]]);

    const { beerBooth, beer } = await seedBooths();
    const sale = await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", submissionId: sid() });
    expect(await refundShopOrder({ orderId: sale.orderId, reason: "x" })).toBe(false); // booth bills use the booth void
  });
});

describe("audit trail", () => {
  it("records who cancelled a line or a bill and who gave a discount", async () => {
    const { cancelItem, cancelOrder, payOrder, placeOrder } = await svc();
    const { auditBetween } = await import("@/server/audit");
    const { todayInShop } = await import("@/server/reports");
    const { rice, cake, table } = await seedMenu();
    const prisma = await db();
    const by = { id: "s1", name: "ก้อย" };
    const a = await placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty: 1 }, { menuItemId: cake.id, qty: 1 }], source: "STAFF", submissionId: sid() });
    const items = await prisma.orderItem.findMany({ where: { orderId: a.orderId } });
    await cancelItem(items.find((i) => i.name === "เค้กช็อกโกแลต")!.id, by);
    await payOrder(a.orderId, { method: "CASH", discount: 1000, by });
    const b = await placeOrder({ tableId: table.id, lines: [{ menuItemId: rice.id, qty: 2 }], source: "STAFF", submissionId: sid() });
    await cancelOrder(b.orderId, by);
    const day = todayInShop();
    const log = await auditBetween(day, day, undefined, "shop");
    expect(log.map((l) => [l.action, l.staffName, l.amount, l.label]).sort()).toEqual([
      ["CANCEL_ITEM", "ก้อย", 12000, "โต๊ะ 1 · เค้กช็อกโกแลต"],
      ["CANCEL_ORDER", "ก้อย", 12000, "โต๊ะ 1"],
      ["DISCOUNT", "ก้อย", 1000, "โต๊ะ 1"],
    ]);
  });
});
