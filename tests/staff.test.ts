import { beforeEach, describe, expect, it } from "vitest";
import { db, reset, seedBooths } from "./helpers";

import { resetLimit } from "@/lib/rateLimit";
// the limiter lives in memory across tests: forget the keys these tests use
beforeEach(async () => {
  await reset();
  for (const u of ["staff1", "staff2", "bee", "bo", "bo2", "nobody", "", "lockme"]) resetLimit(`pinuser:${u}`);
  for (const d of ["dev1", "dev2", "dev3", "d", "d1"]) resetLimit(`pin:${d}`);
});
const staff = () => import("@/server/staff");
const orders = () => import("@/server/orders");
const audit = () => import("@/server/audit");

let n = 0;
const sid = () => `pin-${++n}-${Math.random().toString(36).slice(2)}`;

describe("pin hashing", () => {
  it("accepts the right PIN, rejects others, and salts every hash", async () => {
    const { checkPin, hashPin } = await import("@/lib/pin");
    const a = await hashPin("1234");
    const b = await hashPin("1234");
    expect(a).not.toBe(b);
    expect(a).not.toContain("1234");
    expect(await checkPin("1234", a)).toBe(true);
    expect(await checkPin("1235", a)).toBe(false);
    expect(await checkPin("1234", "garbage")).toBe(false);
  });
});

describe("staff", () => {
  it("is off until the first person is added, and off again when everyone is disabled", async () => {
    const { pinsEnabled, createStaff, setStaffActive } = await staff();
    expect(await pinsEnabled()).toBe(false);
    const p = await createStaff("  น้อง  ปอ ", "123412");
    expect(p.name).toBe("น้อง ปอ");
    expect(await pinsEnabled()).toBe(true);
    await setStaffActive(p.id, false);
    expect(await pinsEnabled()).toBe(false);
  });

  it("validates names and PINs, and refuses a duplicate name", async () => {
    const { createStaff } = await staff();
    await expect(createStaff("", "123412")).rejects.toMatchObject({ code: "INVALID" });
    await expect(createStaff("a".repeat(31), "123412")).rejects.toMatchObject({ code: "INVALID" });
    await expect(createStaff("ปอ", "1234")).rejects.toMatchObject({ code: "INVALID" }); // exactly 6 digits
    await expect(createStaff("ปอ", "12345")).rejects.toMatchObject({ code: "INVALID" });
    await expect(createStaff("ปอ", "12")).rejects.toMatchObject({ code: "INVALID" });
    await expect(createStaff("ปอ", "12ab")).rejects.toMatchObject({ code: "INVALID" });
    await createStaff("Bee", "123412");
    await expect(createStaff("bee", "567856")).rejects.toMatchObject({ code: "INVALID" });
  });

  it("finds the person from the PIN alone, and locks a device after ten wrong tries", async () => {
    const { createStaff, verifyPin } = await staff();
    const p = await createStaff("ปอ", "123412");
    const b = await createStaff("บี", "567856");
    expect(await verifyPin("staff1", "123412", "dev1")).toMatchObject({ id: p.id, name: "ปอ" });
    expect((await verifyPin("staff2", "567856", "dev1")).id).toBe(b.id);
    for (let i = 0; i < 10; i++) await expect(verifyPin("staff1", "000000", "dev2")).rejects.toMatchObject({ code: "INVALID" });
    await expect(verifyPin("staff1", "123412", "dev2")).rejects.toThrow(/หลายครั้ง/); // locked, even with a right PIN
    expect((await verifyPin("staff2", "567856", "dev3")).name).toBe("บี"); // another device, another person: not affected
  });

  it("signs in with user + PIN: same PIN for two people is fine, user names are unique and case-insensitive", async () => {
    const { createStaff, verifyPin, setStaffUsername, setStaffActive } = await staff();
    const p = await createStaff("ปอ", "123412", "STAFF", "ALL", " Bee ");
    const b = await createStaff("บี", "123412", "STAFF", "ALL", "bo"); // same PIN, other user
    expect(await verifyPin("BEE", "123412", "d1")).toMatchObject({ id: p.id });
    expect(await verifyPin("bo", "123412", "d1")).toMatchObject({ id: b.id });
    await expect(verifyPin("bee", "999999", "d1")).rejects.toThrow(/user หรือ PIN/);
    await expect(verifyPin("nobody", "123412", "d1")).rejects.toThrow(/user หรือ PIN/); // same message for a wrong user
    await expect(verifyPin("", "123412", "d1")).rejects.toThrow(/user หรือ PIN/);
    await expect(createStaff("ซี", "111111", "STAFF", "ALL", "BEE")).rejects.toThrow(/user นี้มีคนใช้/);
    await expect(createStaff("ซี", "111111", "STAFF", "ALL", "a b")).rejects.toMatchObject({ code: "INVALID" });
    await expect(setStaffUsername(b.id, "bee")).rejects.toThrow(/user นี้มีคนใช้/);
    await setStaffUsername(b.id, "Bo2");
    await expect(verifyPin("bo", "123412", "d1")).rejects.toMatchObject({ code: "INVALID" });
    expect((await verifyPin("bo2", "123412", "d1")).id).toBe(b.id);
    const auto = await createStaff("ดี", "222222"); // no user given: one is made up
    expect((await verifyPin("staff1", "222222", "d1")).id).toBe(auto.id);
    await setStaffActive(p.id, false);
    await expect(verifyPin("bee", "123412", "d1")).rejects.toMatchObject({ code: "INVALID" });
  });

  it("ten wrong tries on one user name lock that name, whatever device they come from", async () => {
    const { createStaff, verifyPin } = await staff();
    await createStaff("ปอ", "123412", "STAFF", "ALL", "lockme");
    for (let i = 0; i < 10; i++) await expect(verifyPin("lockme", "000000", `dev-${i}`)).rejects.toMatchObject({ code: "INVALID" });
    await expect(verifyPin("lockme", "123412", "dev-new")).rejects.toThrow(/หลายครั้ง/);
  });

  it("changing a PIN takes effect at once", async () => {
    const { createStaff, verifyPin, resetStaffPin } = await staff();
    const p = await createStaff("ปอ", "123412");
    await resetStaffPin(p.id, "999999");
    expect((await verifyPin("staff1", "999999", "d")).name).toBe("ปอ");
    await expect(verifyPin("staff1", "123412", "d")).rejects.toMatchObject({ code: "INVALID" });
  });

  it("turns a disabled person away", async () => {
    const { createStaff, verifyPin, setStaffActive, stillActive } = await staff();
    const p = await createStaff("ปอ", "123412");
    await setStaffActive(p.id, false);
    await expect(verifyPin("staff1", "123412", "d")).rejects.toMatchObject({ code: "INVALID" });
    expect(await stillActive(p.id)).toBeNull();
  });

  it("gives each person a role and a side, and an owner always gets everything", async () => {
    const { createStaff, verifyPin, setStaffAccess, stillActive, listStaff } = await staff();
    const booth = await createStaff("ปอ", "123412", "STAFF", "EVENT");
    const owner = await createStaff("เจ้า", "567856", "OWNER", "EVENT");
    expect(await verifyPin("staff1", "123412", "d")).toMatchObject({ id: booth.id, role: "STAFF", area: "EVENT" });
    expect(await verifyPin("staff2", "567856", "d")).toMatchObject({ id: owner.id, role: "OWNER", area: "ALL" });
    await setStaffAccess(booth.id, "STAFF", "SHOP");
    expect(await stillActive(booth.id)).toMatchObject({ role: "STAFF", area: "SHOP" });
    expect((await listStaff()).find((p) => p.id === booth.id)).toMatchObject({ role: "STAFF", area: "SHOP" });
    await expect(setStaffAccess(booth.id, "ADMIN", "ALL")).rejects.toMatchObject({ code: "INVALID" });
    await expect(setStaffAccess(booth.id, "STAFF", "MOON")).rejects.toMatchObject({ code: "INVALID" });
    await expect(createStaff("x", "432143", "ROOT", "ALL")).rejects.toMatchObject({ code: "INVALID" });
  });

  it("never stores the PIN itself", async () => {
    const { createStaff } = await staff();
    const p = await createStaff("ปอ", "482913");
    const row = await (await db()).staff.findUniqueOrThrow({ where: { id: p.id } });
    expect(row.pinHash.startsWith("scrypt$")).toBe(true);
    expect(row.pinHash).not.toContain("482913");
  });
});

describe("who sold and who cancelled", () => {
  it("records the seller on the bill and shows sales per person", async () => {
    const { boothSale } = await orders();
    const { salesByPerson } = await audit();
    const { riceBooth, rice } = await seedBooths();
    const pop = { id: "s1", name: "ปอ" };
    const bee = { id: "s2", name: "บี" };
    await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 1 }], method: "CASH", submissionId: sid(), soldBy: pop });
    await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 2 }], method: "CASH", submissionId: sid(), soldBy: pop });
    await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 1 }], method: "CASH", submissionId: sid(), soldBy: bee });
    await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 1 }], method: "CASH", submissionId: sid() });
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
    const rows = await salesByPerson(day, day);
    const by = Object.fromEntries(rows.map((r) => [r.name ?? "none", r]));
    expect(by["ปอ"].bills).toBe(2);
    expect(by["บี"].bills).toBe(1);
    expect(by.none.bills).toBe(1);
    expect(by["ปอ"].total).toBeGreaterThan(by["บี"].total);
  });

  it("writes who cancelled, why, and how much to the audit log; an unchanged bill logs nothing", async () => {
    const { boothSale, voidBoothOrder } = await orders();
    const { auditBetween } = await audit();
    const { riceBooth, rice } = await seedBooths();
    const s = await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 1 }], method: "CASH", submissionId: sid(), soldBy: { id: "s1", name: "ปอ" } });
    expect(await voidBoothOrder({ orderId: s.orderId, reason: "ทอนเงินผิด", by: { id: "s2", name: "บี" } })).toBe(true);
    expect(await voidBoothOrder({ orderId: s.orderId, reason: "อีกที", by: { id: "s2", name: "บี" } })).toBe(false);
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
    const log = await auditBetween(day, day);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ action: "VOID", staffName: "บี", reason: "ทอนเงินผิด", label: s.queueLabel, amount: s.total, boothId: riceBooth.id });
    expect((await auditBetween(day, day, "other-booth"))).toHaveLength(0);
  });

  it("still voids when PINs are off (no name recorded)", async () => {
    const { boothSale, voidBoothOrder } = await orders();
    const { auditBetween } = await audit();
    const { riceBooth, rice } = await seedBooths();
    const s = await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 1 }], method: "CASH", submissionId: sid() });
    expect(await voidBoothOrder(s.orderId)).toBe(true);
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
    expect((await auditBetween(day, day))[0].staffName).toBeNull();
  });

  it("keeps the counter's name on a closing count", async () => {
    const { saveBoothClose } = await import("@/server/closing");
    const { riceBooth } = await seedBooths();
    const c = await saveBoothClose({ boothId: riceBooth.id, float: 0, counted: 0, staffName: "ปอ" });
    expect(c.staffName).toBe("ปอ");
  });
});

describe("low stock", () => {
  it("lists tracked items at or under the threshold, emptiest first, and can narrow to one booth", async () => {
    const { lowStockItems } = await import("@/server/catalog");
    const { LOW_STOCK } = await import("@/lib/stock");
    const { beerBooth, beer } = await seedBooths();
    const prisma = await db();
    await prisma.menuItem.update({ where: { id: beer.id }, data: { stock: LOW_STOCK + 1 } });
    expect(await lowStockItems("event")).toHaveLength(0);
    await prisma.menuItem.update({ where: { id: beer.id }, data: { stock: LOW_STOCK } });
    expect((await lowStockItems("event")).map((i) => i.id)).toEqual([beer.id]);
    expect(await lowStockItems("event", beerBooth.id)).toHaveLength(1);
    expect(await lowStockItems("event", "nope")).toHaveLength(0);
    expect(await lowStockItems("shop")).toHaveLength(0); // booth items never count as the restaurant's
  });
});

describe("deleting a person", () => {
  it("removes them but keeps the names already written on bills and the audit trail", async () => {
    const { createStaff, deleteStaff, pinsEnabled, verifyPin } = await staff();
    const { boothSale, voidBoothOrder } = await orders();
    const { riceBooth, rice } = await seedBooths();
    const p = await createStaff("ปอ", "123412");
    const s = await boothSale({ boothId: riceBooth.id, lines: [{ menuItemId: rice.id, qty: 1 }], method: "CASH", submissionId: sid(), soldBy: p });
    await voidBoothOrder({ orderId: s.orderId, reason: "ทดสอบ", by: p });
    await deleteStaff(p.id);
    expect(await pinsEnabled()).toBe(false);
    await expect(verifyPin("staff1", "123412", "d")).rejects.toMatchObject({ code: "INVALID" });
    await expect(deleteStaff(p.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const prisma = await db();
    expect((await prisma.order.findUniqueOrThrow({ where: { id: s.orderId } })).soldByName).toBe("ปอ");
    expect((await prisma.auditLog.findFirstOrThrow()).staffName).toBe("ปอ");
  });
});
