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
    const at = Date.now() - 20 * 60_000;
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
    await expect(boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", submissionId: sid(), offline: { at: Date.now(), expectedTotal: beer.price + 500 } })).rejects.toMatchObject({ code: "INVALID" });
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
  it("labels provisional tickets with a dash so they are never mistaken for queue numbers", () => {
    expect(ticketLabel("A", 3)).toBe("A-3");
  });
});
