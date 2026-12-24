import { beforeEach, describe, expect, it } from "vitest";
import { db, reset, seedBooths } from "./helpers";
import { parseQueue, pendingQty, pendingTotal, ticketLabel } from "@/lib/boothOffline";

const svc = () => import("@/server/orders");
beforeEach(reset);
let n = 0;
const sid = () => `off-${++n}-${Math.random().toString(36).slice(2)}`;

describe("booth offline sync", () => {
  it("books a late sale once, with the device's time and the next real queue number", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    const live = await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", submissionId: sid() });
    const at = Date.now() - 1000;
    const input = { boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH" as const, submissionId: sid(), offline: { at, expectedTotal: beer.price } };
    const a = await boothSale(input);
    const again = await boothSale(input); // the first answer was lost: the device sends it again
    expect(again.orderId).toBe(a.orderId);
    expect(a.queueLabel).not.toBe(live.queueLabel);
    const prisma = await db();
    expect(await prisma.order.count({ where: { boothId: beerBooth.id } })).toBe(2);
    const o = await prisma.order.findUniqueOrThrow({ where: { id: a.orderId } });
    expect(Math.abs(o.createdAt.getTime() - at)).toBeLessThan(1000);
    expect(o.paidAt && Math.abs(o.paidAt.getTime() - at) < 1000).toBe(true);
  });

  it("never gives two sales the same queue number even when sent together", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    const rs = await Promise.all(Array.from({ length: 4 }, () => boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", submissionId: sid(), offline: { at: Date.now() - 60_000, expectedTotal: beer.price } })));
    expect(new Set(rs.map((r) => r.queueLabel)).size).toBe(4);
  });

  it("accepts a sale that the server's stock can no longer cover (goods already handed over)", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths(); // stock 5
    await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 5 }], method: "CASH", submissionId: sid() });
    await expect(boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", submissionId: sid() })).rejects.toMatchObject({ code: "SOLD_OUT" });
    await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 2 }], method: "CASH", submissionId: sid(), offline: { at: Date.now() - 1000, expectedTotal: beer.price * 2 } });
    const prisma = await db();
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: beer.id } })).stock).toBe(0);
    const mv = await prisma.stockMovement.findFirstOrThrow({ where: { menuItemId: beer.id, note: { contains: "เกินสต็อก" } } });
    expect(mv.note).toContain("2 ชิ้น");
  });

  it("refuses to re-price a sale when the menu price changed while offline", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    await expect(boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", submissionId: sid(), offline: { at: Date.now(), expectedTotal: beer.price + 500 } })).rejects.toMatchObject({ code: "PRICE_CHANGED" });
    const prisma = await db();
    expect(await prisma.order.count()).toBe(0);
  });

  it("clamps a wrong device clock", async () => {
    const { soldAt } = await svc();
    const now = Date.now();
    expect(soldAt(now + 3600_000, now).getTime()).toBe(now);
    expect(soldAt(now - 10 * 86400_000, now).getTime()).toBe(now);
    expect(soldAt(now - 60_000, now).getTime()).toBe(now - 60_000);
  });
});

describe("offline queue helpers", () => {
  const sale = (id: string, item: string, qty: number, total: number) => ({ submissionId: id, boothId: "b", at: 1, lines: [{ menuItemId: item, qty, picks: [] }], total, change: 0, ticket: "A-1", state: "pending" as const });
  it("adds up what is parked per item and in money", () => {
    const q = [sale("1", "x", 2, 100), sale("2", "x", 1, 50), sale("3", "y", 4, 400)];
    expect(pendingQty(q).get("x")).toBe(3);
    expect(pendingQty(q).get("y")).toBe(4);
    expect(pendingTotal(q)).toBe(550);
  });
  it("survives damaged storage", () => {
    expect(parseQueue("{not json")).toEqual([]);
    expect(parseQueue(null)).toEqual([]);
    expect(parseQueue('[{"x":1},{"submissionId":"a","lines":[]}]')).toHaveLength(1);
  });
  it("numbers offline tickets by device so two devices can never issue the same one", () => {
    expect(ticketLabel(1, 3)).toBe("1-03");
    expect(ticketLabel(2, 3)).toBe("2-03");
    expect(ticketLabel(1, 12)).toBe("1-12");
  });
});

describe("cash limit and report counts", () => {
  it("refuses an absurd cash amount with a Thai message and books nothing", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    await expect(boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", received: 2_000_000_000, submissionId: sid() })).rejects.toMatchObject({ code: "BAD_AMOUNT" });
    await expect(boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], payments: [{ method: "CASH", amount: beer.price, received: 3_000_000_000 }], submissionId: sid() })).rejects.toMatchObject({ code: "BAD_AMOUNT" });
    expect(await (await db()).order.count()).toBe(0);
  });

  it("counts a split bill once, not once per payment method", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    const one = (extra: object) => boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], submissionId: sid(), ...extra } as never);
    await one({ method: "CASH" });
    await one({ method: "PROMPTPAY" });
    await one({ payments: [{ method: "CASH", amount: 1000 }, { method: "PROMPTPAY", amount: beer.price - 1000 }] });
    const { salesReport } = await import("@/server/reports");
    const day = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
    const r = await salesReport(day, day, undefined, "event");
    expect(r.bills).toBe(3);
    expect(r.splitBills).toBe(1);
    expect(r.byMethod.find((m) => m.method === "CASH")?.count).toBe(1);
    expect(r.byMethod.find((m) => m.method === "PROMPTPAY")?.count).toBe(1);
    expect(r.byMethod.reduce((s, m) => s + m.total, 0)).toBe(beer.price * 3);
  });
});

describe("offline sales the owner must see", () => {
  const off = (extra: object = {}) => ({ at: Date.now() - 1000, expectedTotal: 0, ...extra });

  it("books a sale at the price actually charged when the menu changed, and logs it", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    const prisma = await db();
    await prisma.menuItem.update({ where: { id: beer.id }, data: { price: beer.price + 1000 } }); // 80 -> 90 while the device was offline
    const input = { boothId: beerBooth.id, method: "CASH" as const, received: beer.price, submissionId: sid(), lines: [{ menuItemId: beer.id, qty: 1, unit: beer.price }] };
    await expect(boothSale({ ...input, offline: off({ expectedTotal: beer.price }) })).rejects.toMatchObject({ code: "PRICE_CHANGED" });
    expect(await prisma.order.count()).toBe(0);
    const r = await boothSale({ ...input, offline: off({ expectedTotal: beer.price, accept: true }) });
    expect(r.total).toBe(beer.price);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: "OFFLINE_REPRICED" } });
    expect(log.amount).toBe(beer.price);
    expect(log.orderId).toBe(r.orderId);
  });

  it("writes an audit row for stock that ran out while offline, and tells the cashier", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths(); // stock 5
    const r = await boothSale({ boothId: beerBooth.id, method: "CASH", submissionId: sid(), lines: [{ menuItemId: beer.id, qty: 7 }], offline: off({ expectedTotal: beer.price * 7 }) });
    expect(r.notice).toContain("ขายเกินสต็อก");
    const prisma = await db();
    const rows = await prisma.auditLog.findMany({ where: { action: "OFFLINE_OVERSELL" } });
    expect(rows).toHaveLength(1);
    expect(rows[0].reason).toContain("2 ชิ้น");
    const { auditBetween } = await import("@/server/audit");
    const day = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
    expect((await auditBetween(day, day, undefined, "event")).some((a) => a.action === "OFFLINE_OVERSELL")).toBe(true);
  });

  it("flags two bills that carry the same slip number, and keeps memo rows out of the list", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    const mk = (ticket: string) => boothSale({ boothId: beerBooth.id, method: "CASH", submissionId: sid(), lines: [{ menuItemId: beer.id, qty: 1 }], offline: off({ expectedTotal: beer.price, ticket }) });
    expect((await mk("1-01")).notice).toBeUndefined();
    expect((await mk("2-01")).notice).toBeUndefined();
    expect((await mk("1-01")).notice).toContain("1-01");
    const { auditBetween } = await import("@/server/audit");
    const day = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
    const list = await auditBetween(day, day, undefined, "event");
    expect(list.map((a) => a.action)).toEqual(["OFFLINE_DUP_TICKET"]);
  });

  it("does not call an early-morning slip a duplicate of last night's, and re-sent sales get the same notice", async () => {
    const { boothSale } = await svc();
    const { dayStart, todayInShop } = await import("@/server/reports");
    const { beerBooth, beer } = await seedBooths();
    const midnight = dayStart(todayInShop()).getTime();
    const mk = (ticket: string, at: number, submissionId = sid()) => boothSale({ boothId: beerBooth.id, method: "CASH", submissionId, lines: [{ menuItemId: beer.id, qty: 1 }], offline: { at, expectedTotal: beer.price, ticket } });
    await mk("1-01", midnight - 10 * 60_000); // last night
    expect((await mk("1-01", midnight + 60_000)).notice).toBeUndefined(); // this morning: a new day, not a clash
    const id = sid();
    const first = await mk("1-01", midnight + 120_000, id); // really a clash within today
    expect(first.notice).toContain("1-01");
    const again = await mk("1-01", midnight + 120_000, id); // the answer was lost, the device sends it again
    expect(again.duplicate).toBe(true);
    expect(again.notice).toContain("1-01");
  });
});

describe("seller device numbers", () => {
  it("gives each booth seller their own number, never twice, and frees it when switched off", async () => {
    const staff = await import("@/server/staff");
    const a = await staff.createStaff("เอ", "111111", "STAFF", "EVENT");
    const b = await staff.createStaff("บี", "222222", "STAFF", "EVENT");
    const shopOnly = await staff.createStaff("ซี", "333333", "STAFF", "SHOP");
    const nums = await staff.deviceNumbers(a.id);
    expect(nums.mine).toBe(1);
    expect((await staff.deviceNumbers(b.id)).mine).toBe(2);
    expect((await staff.deviceNumbers(shopOnly.id)).mine).toBeNull(); // shop-only people have none
    await expect(staff.setStaffDeviceNo(b.id, 1)).rejects.toMatchObject({ message: expect.stringContaining("เอ") });
    await expect(staff.setStaffDeviceNo(b.id, 10)).rejects.toMatchObject({ code: "INVALID" });
    await staff.setStaffDeviceNo(b.id, 5);
    expect((await staff.deviceNumbers(b.id)).taken).toEqual([1, 5]);
    await staff.setStaffActive(a.id, false);
    expect((await staff.deviceNumbers(null)).taken).toEqual([5]); // 1 is free again
    const c = await staff.createStaff("ดี", "444444", "STAFF", "ALL");
    expect((await staff.deviceNumbers(c.id)).mine).toBe(1);
  });
});

describe("one device per seller", () => {
  it("a newer sign-in replaces the older one; shop-only people and the owner password are not affected", async () => {
    const staff = await import("@/server/staff");
    const a = await staff.createStaff("เอ", "111111", "STAFF", "EVENT");
    const shop = await staff.createStaff("ร้าน", "222222", "STAFF", "SHOP");
    const first = await staff.beginStaffSession(a.id);
    expect(first).toBeTruthy();
    expect(await staff.stillActive(a.id, first)).not.toBeNull();
    const second = await staff.beginStaffSession(a.id); // signs in on another device
    expect(second).not.toBe(first);
    expect(await staff.stillActive(a.id, first)).toBeNull(); // the old device is out...
    expect(await staff.stillActive(a.id, first, true)).not.toBeNull(); // ...but its cookie is still recognisable, to hand in offline sales
    expect(await staff.stillActive(a.id, second)).not.toBeNull();
    expect(await staff.beginStaffSession(shop.id)).toBeNull(); // no device number: no limit
    expect(await staff.stillActive(shop.id, null)).not.toBeNull();
  });
});

describe("report page version", () => {
  it("changes when that area's numbers change and ignores the other area", async () => {
    const { reportVersion } = await import("@/server/reportVersion");
    const { boothSale } = await svc();
    const { beerBooth, riceBooth, beer, rice } = await seedBooths();
    const ev0 = await reportVersion("event");
    const shop0 = await reportVersion("shop");
    const beer0 = await reportVersion("event", beerBooth.id);
    const rice0 = await reportVersion("event", riceBooth.id);
    expect(await reportVersion("event")).toBe(ev0); // nothing happened: same answer
    await boothSale({ boothId: beerBooth.id, method: "CASH", submissionId: sid(), lines: [{ menuItemId: beer.id, qty: 1 }] });
    expect(await reportVersion("event")).not.toBe(ev0);
    expect(await reportVersion("event", beerBooth.id)).not.toBe(beer0);
    expect(await reportVersion("event", riceBooth.id)).toBe(rice0); // another booth: unchanged
    expect(await reportVersion("shop")).toBe(shop0); // the restaurant: unchanged
    void rice;
  });
});

import { queuedTicket } from "@/lib/boothOffline";
describe("one ticket per sale kept on the device", () => {
  it("returns the ticket already kept for that submission id, none for another", () => {
    const q = [{ submissionId: "a", ticket: "2-01" }, { submissionId: "b", ticket: "2-02" }] as never;
    expect(queuedTicket(q, "b")).toBe("2-02");
    expect(queuedTicket(q, "c")).toBeNull();
    expect(queuedTicket([], "a")).toBeNull();
  });
});
