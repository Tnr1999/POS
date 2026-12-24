import { beforeEach, describe, expect, it } from "vitest";
import { db, reset, seedBooths, seedMenu } from "./helpers";

const svc = () => import("@/server/orders");
beforeEach(reset);

let n = 0;
const sid = () => `sale-${++n}-${Math.random().toString(36).slice(2)}`;

describe("boothSale", () => {
  it("sells, numbers the queue per booth and takes the money in one go", async () => {
    const { boothSale } = await svc();
    const { riceBooth, beerBooth, rice, beer } = await seedBooths();
    const a1 = await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 2 }], method: "CASH", received: 20000, submissionId: sid() });
    const a2 = await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 1 }], method: "PROMPTPAY", submissionId: sid() });
    const b1 = await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", submissionId: sid() });
    expect([a1.queueLabel, a2.queueLabel, b1.queueLabel]).toEqual(["A1", "A2", "B1"]);
    expect([a1.total, a1.change]).toEqual([10000, 10000]);
    expect(a2.change).toBe(0);

    const prisma = await db();
    const order = await prisma.order.findUniqueOrThrow({ where: { id: a1.orderId }, include: { items: true } });
    expect(order.status).toBe("PAID");
    expect(order.boothId).toBe(riceBooth.id);
    expect(order.payMethod).toBe("CASH");
    expect(order.items.every((i) => i.status === "SERVED")).toBe(true); // nothing lands on the kitchen board
  });

  it("counts stock for beer, and not for rice", async () => {
    const { boothSale } = await svc();
    const { riceBooth, beerBooth, rice, beer } = await seedBooths();
    await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 2 }], method: "CASH", submissionId: sid() });
    await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 9 }], method: "CASH", submissionId: sid() });
    const prisma = await db();
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: beer.id } })).stock).toBe(3);
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: rice.id } })).stock).toBe(0);
    expect(await prisma.stockMovement.count()).toBe(1);
  });

  it("is all-or-nothing: sold out or underpaid leaves no bill, no lost stock, no used queue number", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    await expect(boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 6 }], method: "CASH", submissionId: sid() })).rejects.toMatchObject({ code: "SOLD_OUT" });
    await expect(boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 2 }], method: "CASH", received: 100, submissionId: sid() })).rejects.toMatchObject({ code: "UNDERPAID" });
    const prisma = await db();
    expect(await prisma.order.count()).toBe(0);
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: beer.id } })).stock).toBe(5);
    const ok = await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", submissionId: sid() });
    expect(ok.queueLabel).toBe("B1");
  });

  it("a retried press (same submissionId) returns the same sale and charges once", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    const id = sid();
    const input = { boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 2 }], method: "CASH" as const, received: 20000, submissionId: id };
    const first = await boothSale(input);
    const again = await boothSale(input);
    expect(again.orderId).toBe(first.orderId);
    expect(again.duplicate).toBe(true);
    expect(again.queueLabel).toBe(first.queueLabel);
    const prisma = await db();
    expect(await prisma.order.count()).toBe(1);
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: beer.id } })).stock).toBe(3);
  });

  it("two devices pressing at once never share a queue number or oversell", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", submissionId: sid() })),
    );
    const ok = results.filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof boothSale>>> => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected");
    expect(ok).toHaveLength(5); // exactly the 5 in stock
    expect(failed).toHaveLength(3);
    expect(new Set(ok.map((r) => r.value.queueNo)).size).toBe(5);
    expect(ok.map((r) => r.value.queueNo).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
    const prisma = await db();
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: beer.id } })).stock).toBe(0);
  });

  it("will not sell another booth's item", async () => {
    const { boothSale } = await svc();
    const { riceBooth, beer } = await seedBooths();
    await expect(boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", submissionId: sid() })).rejects.toMatchObject({ code: "ITEM_UNAVAILABLE" });
  });

  it("refuses a closed booth", async () => {
    const { boothSale } = await svc();
    const { riceBooth, rice } = await seedBooths();
    const prisma = await db();
    await prisma.booth.update({ where: { id: riceBooth.id }, data: { active: false } });
    await expect(boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 1 }], method: "CASH", submissionId: sid() })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("boothSaleStatus (a lost answer)", () => {
  it("says whether a sale id reached the system, read only, never double-booking", async () => {
    const { boothSale, boothSaleStatus } = await svc();
    const { riceBooth, beerBooth, rice } = await seedBooths();
    const id = sid();
    expect(await boothSaleStatus(riceBooth.id, id)).toBeNull();
    const first = await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 1 }], method: "PROMPTPAY", submissionId: id });
    const st = await boothSaleStatus(riceBooth.id, id);
    expect(st?.orderId).toBe(first.orderId);
    expect(st?.pays).toEqual([{ method: "PROMPTPAY", amount: first.total }]);
    expect(await boothSaleStatus(beerBooth.id, id)).toBeNull(); // another booth never sees it
    const again = await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 1 }], method: "CASH", submissionId: id });
    expect([again.duplicate, again.orderId]).toEqual([true, first.orderId]);
    const prisma = await db();
    expect(await prisma.order.count({ where: { boothId: riceBooth.id } })).toBe(1);
  });
});

describe("voidBoothOrder", () => {
  it("cancels a paid bill, returns stock and drops it from sales", async () => {
    const { boothSale, voidBoothOrder } = await svc();
    const { salesReport, todayInShop } = await import("@/server/reports");
    const { beerBooth, beer } = await seedBooths();
    const sale = await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 2 }], method: "CASH", submissionId: sid() });
    const today = todayInShop();
    expect((await salesReport(today, today)).total).toBe(16000);

    expect(await voidBoothOrder(sale.orderId)).toBe(true);
    expect(await voidBoothOrder(sale.orderId)).toBe(false); // second time: nothing to do
    const prisma = await db();
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: beer.id } })).stock).toBe(5);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: sale.orderId } })).status).toBe("CANCELLED");
    expect((await salesReport(today, today)).total).toBe(0);
  });

  it("leaves non-booth bills alone", async () => {
    const { voidBoothOrder } = await svc();
    const prisma = await db();
    const o = await prisma.order.create({ data: { status: "PAID", total: 100, paidAt: new Date() } });
    expect(await voidBoothOrder(o.id)).toBe(false);
  });
});

describe("menu options at a booth", () => {
  async function teaBooth() {
    const { parseOptionsText } = await import("@/lib/options");
    const prisma = await db();
    const booth = await prisma.booth.create({ data: { name: "บูธน้ำชง", prefix: "C", sort: 3 } });
    const r = parseOptionsText("หวาน* : ปกติ | น้อย\nท็อปปิ้ง+ : ไข่มุก +10 | วิป +15");
    if (!r.ok) throw new Error("parse");
    const tea = await prisma.menuItem.create({ data: { name: "ชาไทย", price: 4000, boothId: booth.id, options: r.groups } });
    return { booth, tea };
  }

  it("prices the line with the chosen options and keeps them in the note", async () => {
    const { boothSale } = await svc();
    const { booth, tea } = await teaBooth();
    const r = await boothSale({
      boothId: booth.id, method: "CASH", received: 20000, submissionId: sid(),
      lines: [
        { menuItemId: tea.id, qty: 2, picks: [{ group: "หวาน", choice: "น้อย" }, { group: "ท็อปปิ้ง", choice: "ไข่มุก" }] }, // 50 x 2
        { menuItemId: tea.id, qty: 1, picks: [{ group: "หวาน", choice: "ปกติ" }] }, // 40
      ],
    });
    expect(r.total).toBe(14000);
    const prisma = await db();
    const items = await prisma.orderItem.findMany({ where: { orderId: r.orderId }, orderBy: { price: "desc" } });
    expect(items.map((i) => [i.price, i.qty, i.note])).toEqual([[5000, 2, "น้อย · ไข่มุก"], [4000, 1, "ปกติ"]]);
  });

  it("refuses a sale with a missing or unknown option, and leaves nothing behind", async () => {
    const { boothSale } = await svc();
    const { booth, tea } = await teaBooth();
    await expect(boothSale({ boothId: booth.id, method: "CASH", submissionId: sid(), lines: [{ menuItemId: tea.id, qty: 1 }] })).rejects.toMatchObject({ code: "INVALID" });
    await expect(boothSale({ boothId: booth.id, method: "CASH", submissionId: sid(), lines: [{ menuItemId: tea.id, qty: 1, picks: [{ group: "หวาน", choice: "หวานมาก" }] }] })).rejects.toMatchObject({ code: "INVALID" });
    const prisma = await db();
    expect(await prisma.order.count()).toBe(0);
  });

  it("ignores options sent for a restaurant order", async () => {
    const { placeOrder } = await svc();
    const { rice } = await seedMenu();
    const { orderId } = await placeOrder({ lines: [{ menuItemId: rice.id, qty: 1, picks: [{ group: "x", choice: "y" }] }], source: "STAFF" });
    const prisma = await db();
    expect((await prisma.orderItem.findFirstOrThrow({ where: { orderId } })).note).toBeNull();
  });
});

describe("booth discount", () => {
  it("takes the discount off the bill and reports it", async () => {
    const { boothSale } = await svc();
    const { riceBooth, rice } = await seedBooths();
    const { salesReport, todayInShop } = await import("@/server/reports");
    const r = await boothSale({ boothId: riceBooth.id, method: "CASH", discount: 1000, received: 10000, submissionId: sid(), lines: [{ menuItemId: rice.id, qty: 2 }] }); // 100 - 10
    expect([r.total, r.change]).toEqual([9000, 1000]);
    const day = todayInShop();
    const rep = await salesReport(day, day, riceBooth.id);
    expect([rep.total, rep.discount]).toEqual([9000, 1000]);
  });
});

describe("booth close", () => {
  it("works out the expected cash itself and keeps every count", async () => {
    const { boothSale } = await svc();
    const { saveBoothClose, recentCloses, boothCashSales, closesBetween } = await import("@/server/closing");
    const { todayInShop } = await import("@/server/reports");
    const { riceBooth, beerBooth, rice } = await seedBooths();
    await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 2 }], method: "CASH", submissionId: sid() }); // 100 cash
    await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 1 }], method: "PROMPTPAY", submissionId: sid() }); // transfer, not in the drawer
    const day = todayInShop();
    expect(await boothCashSales(riceBooth.id, day)).toBe(10000);

    const a = await saveBoothClose({ boothId: riceBooth.id, float: 50000, counted: 59000, note: " ทอนผิด " });
    expect([a.expected, a.diff, a.note]).toEqual([60000, -1000, "ทอนผิด"]);
    const b = await saveBoothClose({ boothId: riceBooth.id, float: 50000, counted: 60000 });
    expect(b.diff).toBe(0);
    expect((await recentCloses(riceBooth.id)).map((c) => c.diff)).toEqual([0, -1000]); // newest first
    expect(await recentCloses(beerBooth.id)).toEqual([]);
    expect((await closesBetween(day, day)).length).toBe(2);
    expect((await closesBetween(day, day, beerBooth.id)).length).toBe(0);
  });

  it("a voided bill leaves the drawer total, and bad amounts are refused", async () => {
    const { boothSale, voidBoothOrder } = await svc();
    const { saveBoothClose } = await import("@/server/closing");
    const { riceBooth, rice } = await seedBooths();
    const s = await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 2 }], method: "CASH", submissionId: sid() });
    await voidBoothOrder(s.orderId);
    expect((await saveBoothClose({ boothId: riceBooth.id, float: 0, counted: 0 })).expected).toBe(0);
    await expect(saveBoothClose({ boothId: riceBooth.id, float: -1, counted: 0 })).rejects.toMatchObject({ code: "BAD_AMOUNT" });
    await expect(saveBoothClose({ boothId: riceBooth.id, float: 0, counted: 1.5 })).rejects.toMatchObject({ code: "BAD_AMOUNT" });
    await expect(saveBoothClose({ boothId: "nope", float: 0, counted: 0 })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("reports by booth", () => {
  it("filters to one booth and splits the cash for drawer counting", async () => {
    const { boothSale } = await svc();
    const { salesReport, todayInShop } = await import("@/server/reports");
    const { riceBooth, beerBooth, rice, beer } = await seedBooths();
    await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 2 }], method: "CASH", submissionId: sid() }); // 100
    await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 1 }], method: "PROMPTPAY", submissionId: sid() }); // 50
    await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 3 }], method: "CASH", submissionId: sid() }); // 240
    const day = todayInShop();

    const all = await salesReport(day, day);
    expect([all.bills, all.total]).toEqual([3, 39000]);
    const rows = Object.fromEntries(all.byBooth.map((b) => [b.boothId, b]));
    expect(rows[riceBooth.id]).toMatchObject({ bills: 2, total: 15000, cash: 10000 });
    expect(rows[beerBooth.id]).toMatchObject({ bills: 1, total: 24000, cash: 24000 });

    const rice1 = await salesReport(day, day, riceBooth.id);
    expect([rice1.bills, rice1.total]).toEqual([2, 15000]);
    expect(rice1.byMethod.find((m) => m.method === "CASH")?.total).toBe(10000);
    expect(rice1.top.map((t) => t.name)).toEqual(["ข้าวผัด"]); // beer is not in this booth's best sellers
    expect(rice1.series.reduce((s, x) => s + x.total, 0)).toBe(15000);
  });
});

describe("reports by area", () => {
  it("keeps restaurant sales and booth sales apart", async () => {
    const { boothSale } = await svc();
    const { salesReport, todayInShop } = await import("@/server/reports");
    const { stockOverview } = await import("@/server/catalog");
    const { riceBooth, beerBooth, rice, beer } = await seedBooths();
    const prisma = await db();
    await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 2 }], method: "CASH", submissionId: sid() }); // 100
    await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", submissionId: sid() }); // 80
    await prisma.order.create({ data: { status: "PAID", total: 7000, paidAt: new Date(), payMethod: "CASH", subtotal: 7000 } }); // restaurant bill
    const day = todayInShop();

    expect((await salesReport(day, day)).total).toBe(25000);
    const shop = await salesReport(day, day, undefined, "shop");
    const event = await salesReport(day, day, undefined, "event");
    expect([shop.bills, shop.total]).toEqual([1, 7000]);
    expect([event.bills, event.total]).toEqual([2, 18000]);
    expect(event.byBooth.length).toBe(2);
    expect(shop.byBooth.every((b) => b.boothId === null)).toBe(true);
    expect(shop.series.reduce((x, y) => x + y.total, 0)).toBe(7000);
    expect(event.byMethod.reduce((x, y) => x + y.total, 0)).toBe(18000);

    // stock: the beer is a booth item, so only the event view lists it
    expect((await stockOverview("event")).items.map((i) => i.name)).toEqual([beer.name]);
    expect((await stockOverview("shop")).items).toEqual([]);
  });
});

describe("report time buckets", () => {
  it("buckets by Bangkok time (UTC+7) with the shop day starting at 02:00", async () => {
    const { salesReport, todayInShop, dayStart } = await import("@/server/reports");
    const prisma = await db();
    // Bangkok: 20:30 on the 16th, 01:00 on the 17th (still the 16th's night), 01:59 on the 17th (still the 16th), 02:00 on the 17th (the 17th begins)
    await prisma.order.create({ data: { status: "PAID", total: 1000, paidAt: new Date("2026-12-16T13:30:00Z") } });
    await prisma.order.create({ data: { status: "PAID", total: 2000, paidAt: new Date("2026-12-16T18:00:00Z") } });
    await prisma.order.create({ data: { status: "PAID", total: 4000, paidAt: new Date("2026-12-16T18:59:00Z") } });
    await prisma.order.create({ data: { status: "PAID", total: 8000, paidAt: new Date("2026-12-16T19:00:00Z") } });

    const hourly = await salesReport("2026-12-16", "2026-12-16");
    expect(hourly.total).toBe(7000);
    expect(hourly.series).toEqual([{ label: "20", count: 1, total: 1000 }, { label: "01", count: 2, total: 6000 }]); // 00 and 01 come last

    const daily = await salesReport("2026-12-16", "2026-12-17");
    expect(daily.series).toEqual([
      { label: "2026-12-16", count: 3, total: 7000 },
      { label: "2026-12-17", count: 1, total: 8000 },
    ]);

    // the one rule everything shares
    expect(todayInShop(new Date("2026-12-16T18:59:00Z"))).toBe("2026-12-16"); // 01:59
    expect(todayInShop(new Date("2026-12-16T19:00:00Z"))).toBe("2026-12-17"); // 02:00
    expect(todayInShop(new Date("2026-12-16T16:59:59Z"))).toBe("2026-12-16"); // 23:59
    expect(todayInShop(new Date("2026-12-16T17:00:00Z"))).toBe("2026-12-16"); // 00:00 is still the 16th
    expect(dayStart("2026-12-17").toISOString()).toBe("2026-12-16T19:00:00.000Z");
  });
});

describe("boothSale expectedTotal (price moved while the pay screen was open)", () => {
  const setPrice = async (id: string, price: number) => { const prisma = await db(); await prisma.menuItem.update({ where: { id }, data: { price } }); };
  const nothingBooked = async (beerId: string) => {
    const prisma = await db();
    expect(await prisma.order.count()).toBe(0);
    expect((await prisma.menuItem.findUniqueOrThrow({ where: { id: beerId } })).stock).toBe(5);
  };

  it("refuses when the price went up (cash): no bill, no stock, PRICE_CHANGED with the new total", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    await setPrice(beer.id, 9000);
    await expect(boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", received: 8000, expectedTotal: 8000, submissionId: sid() })).rejects.toMatchObject({ code: "PRICE_CHANGED", message: expect.stringContaining("90") });
    await nothingBooked(beer.id);
  });

  it("refuses when the price went down (transfer)", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    await setPrice(beer.id, 7000);
    await expect(boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "PROMPTPAY", expectedTotal: 8000, submissionId: sid() })).rejects.toMatchObject({ code: "PRICE_CHANGED" });
    await nothingBooked(beer.id);
  });

  it("refuses a split bill whose total moved, with the same message", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    await setPrice(beer.id, 9000);
    await expect(boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], payments: [{ method: "CASH", amount: 4000, received: 4000 }, { method: "PROMPTPAY", amount: 4000, received: 4000 }], expectedTotal: 8000, submissionId: sid() })).rejects.toMatchObject({ code: "PRICE_CHANGED" });
    await nothingBooked(beer.id);
  });

  it("sells when it matches, with a discount counted in", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    const r = await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", received: 10000, discount: 1000, expectedTotal: 7000, submissionId: sid() });
    expect([r.total, r.change]).toEqual([7000, 3000]);
    await expect(boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", received: 10000, discount: 1000, expectedTotal: 8000, submissionId: sid() })).rejects.toMatchObject({ code: "PRICE_CHANGED" });
  });

  it("a resend with the same submissionId returns the booked bill even if the price has moved since", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    const id = sid();
    const input = { boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH" as const, received: 8000, expectedTotal: 8000, submissionId: id };
    const first = await boothSale(input);
    await setPrice(beer.id, 9000);
    const again = await boothSale(input);
    expect([again.orderId, again.duplicate]).toEqual([first.orderId, true]);
  });

  it("an older page that does not send the field still sells", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    await setPrice(beer.id, 9000);
    const r = await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1 }], method: "CASH", received: 9000, submissionId: sid() });
    expect(r.total).toBe(9000);
  });

  it("offline sales keep their own rule (expectedTotal inside offline, accept)", async () => {
    const { boothSale } = await svc();
    const { beerBooth, beer } = await seedBooths();
    await setPrice(beer.id, 9000);
    await expect(boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1, unit: 8000 }], method: "CASH", received: 8000, submissionId: sid(), offline: { at: Date.now(), expectedTotal: 8000 } })).rejects.toMatchObject({ code: "PRICE_CHANGED" });
    const ok = await boothSale({ boothId: beerBooth.id, lines: [{ menuItemId: beer.id, qty: 1, unit: 8000 }], method: "CASH", received: 8000, submissionId: sid(), offline: { at: Date.now(), expectedTotal: 8000, accept: true } });
    expect(ok.total).toBe(8000);
  });
});
