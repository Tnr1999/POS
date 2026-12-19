import { describe, expect, it } from "vitest";
import { baht, parseBaht, satangToInput } from "@/lib/money";
import { calcTotals } from "@/lib/totals";
import { crc16, normalizePromptPayId, promptPayPayload } from "@/lib/promptpay";
import { areaOfPath, canAccess, canWorkIn, kitchenMayOpen, passwordMatches, signSession, verifySession, verifySessionFull } from "@/lib/auth";
import { hit } from "@/lib/rateLimit";
import { distinctIconIds } from "@/lib/foodIcon";

describe("money", () => {
  it("formats whole and fractional baht", () => {
    expect(baht(12500)).toBe("125");
    expect(baht(12550)).toBe("125.50");
    expect(baht(123456700)).toBe("1,234,567");
  });
  it("parses typed amounts without float error", () => {
    expect(parseBaht("125")).toBe(12500);
    expect(parseBaht("125.5")).toBe(12550);
    expect(parseBaht("1,250.75")).toBe(125075);
    expect(parseBaht("0.1")).toBe(10);
    expect(parseBaht("19.99")).toBe(1999);
  });
  it("rejects junk", () => {
    for (const bad of ["", "abc", "-5", "1.234", "1e3", "12.", ".5"]) expect(parseBaht(bad)).toBeNull();
  });
  it("round-trips through an input string", () => {
    for (const v of [0, 5, 100, 1050, 12345]) expect(parseBaht(satangToInput(v))).toBe(v);
  });
});

describe("calcTotals", () => {
  const lines = [
    { price: 5000, qty: 2 },
    { price: 3500, qty: 1 },
  ]; // 135.00
  it("plain total", () => {
    expect(calcTotals({ lines })).toEqual({ subtotal: 13500, discount: 0, serviceAmount: 0, total: 13500 });
  });
  it("discount is clamped to the subtotal", () => {
    expect(calcTotals({ lines, discount: 999999 }).total).toBe(0);
    expect(calcTotals({ lines, discount: -50 }).discount).toBe(0);
  });
  it("service charge is taken after discount", () => {
    const t = calcTotals({ lines, discount: 1500, serviceBp: 1000 });
    expect(t.serviceAmount).toBe(1200);
    expect(t.total).toBe(13200);
  });
  it("components always add back up to the total", () => {
    for (const serviceBp of [0, 500, 1000]) {
      const t = calcTotals({ lines, discount: 333, serviceBp });
      expect(t.subtotal - t.discount + t.serviceAmount).toBe(t.total);
    }
  });
});

describe("promptpay", () => {
  it("crc16 matches the CCITT-FALSE check value", () => {
    expect(crc16("123456789")).toBe("29B1");
  });
  it("normalises ids", () => {
    expect(normalizePromptPayId("081-234-5678")).toEqual({ kind: "phone", value: "0066812345678" });
    expect(normalizePromptPayId("1-2345-67890-12-3")).toEqual({ kind: "id", value: "1234567890123" });
    expect(normalizePromptPayId("12345")).toBeNull();
  });
  it("builds a self-consistent payload", () => {
    const p = promptPayPayload("0812345678", 15050)!;
    expect(p.startsWith("000201010212")).toBe(true);
    expect(p).toContain("A000000677010111");
    expect(p).toContain("5406150.50");
    expect(p).toContain("5802TH");
    expect(p.slice(-4)).toBe(crc16(p.slice(0, -4)));
  });
  it("without an amount it is the static variant", () => {
    const p = promptPayPayload("0812345678")!;
    expect(p.startsWith("000201010211")).toBe(true);
    expect(p).not.toContain("5406");
  });
  it("returns null for a bad id", () => {
    expect(promptPayPayload("nope", 100)).toBeNull();
  });
});

describe("auth", () => {
  const secret = "unit-test-secret-unit-test-secret";
  it("round-trips a session and keeps the role", async () => {
    const t = await signSession("STAFF", secret);
    expect(await verifySession(t, secret)).toBe("STAFF");
  });
  it("rejects tampering, wrong secret and expiry", async () => {
    const t = await signSession("STAFF", secret);
    const [p, s] = t.split(".");
    const forged = btoa(JSON.stringify({ r: "OWNER", e: 9999999999 })).replace(/=+$/, "") + "." + s;
    expect(await verifySession(forged, secret)).toBeNull();
    expect(await verifySession(t, "another-secret-another-secret!!")).toBeNull();
    expect(await verifySession(p + "." + "AAAA", secret)).toBeNull();
    const old = await signSession("OWNER", secret, Date.now() - 8 * 24 * 3600 * 1000);
    expect(await verifySession(old, secret)).toBeNull();
    expect(await verifySession(undefined, secret)).toBeNull();
    expect(await verifySession("garbage", secret)).toBeNull();
  });
  it("compares passwords", async () => {
    expect(await passwordMatches("abc", "abc", secret)).toBe(true);
    expect(await passwordMatches("abd", "abc", secret)).toBe(false);
    expect(await passwordMatches("abc", undefined, secret)).toBe(false);
  });
  it("owner can do everything, staff only staff things", () => {
    expect(canAccess("OWNER", "OWNER")).toBe(true);
    expect(canAccess("OWNER", "STAFF")).toBe(true);
    expect(canAccess("STAFF", "OWNER")).toBe(false);
    expect(canAccess(null, "STAFF")).toBe(false);
  });
});

describe("per-person sessions", () => {
  const secret = "test-secret-0123456789";
  const who = { id: "s1", name: "ปอ", area: "EVENT" as const };

  it("carries who and which side a person may open, and rejects tampering or expiry", async () => {
    const t = await signSession("STAFF", secret, 1_000_000, who, 60);
    expect(await verifySessionFull(t, secret, 1_000_000)).toEqual({ role: "STAFF", area: "EVENT", staffId: "s1", name: "ปอ" });
    expect(await verifySessionFull(t, "another-secret-0123456", 1_000_000)).toBeNull();
    expect(await verifySessionFull(t, secret, 1_000_000 + 61_000)).toBeNull();
    const [, sig] = t.split(".");
    const forged = btoa(JSON.stringify({ r: "OWNER", e: 9_999_999_999, a: "ALL", i: "s1", n: "x" })).replace(/=+$/, "");
    expect(await verifySessionFull(`${forged}.${sig}`, secret, 1_000_000)).toBeNull();
  });

  it("a shop-password session has no name and opens everything; an owner always opens everything", async () => {
    const plain = await signSession("STAFF", secret, 1_000_000);
    expect(await verifySessionFull(plain, secret, 1_000_000)).toEqual({ role: "STAFF", area: "ALL", staffId: null, name: null });
    const owner = await signSession("OWNER", secret, 1_000_000, { id: "o", name: "เจ้าของ", area: "EVENT" });
    expect((await verifySessionFull(owner, secret, 1_000_000))?.area).toBe("ALL");
    expect(await verifySession(plain, secret, 1_000_000)).toBe("STAFF");
  });

  it("keeps people on their own side", () => {
    expect(canWorkIn("EVENT", "EVENT")).toBe(true);
    expect(canWorkIn("EVENT", "SHOP")).toBe(false);
    expect(canWorkIn("ALL", "SHOP")).toBe(true);
    expect(areaOfPath("/shop/kitchen")).toBe("SHOP");
    expect(areaOfPath("/api/live/kitchen")).toBe("SHOP");
    expect(areaOfPath("/event/abc")).toBe("EVENT");
    expect(areaOfPath("/api/live/booth/abc")).toBe("EVENT");
    expect(areaOfPath("/settings")).toBeNull();
    expect(areaOfPath("/receipt/1")).toBeNull();
    expect(areaOfPath("/shopping")).toBeNull();
  });
});

describe("rateLimit", () => {
  it("allows up to the limit then blocks, then recovers", () => {
    const k = "t-" + Math.random();
    expect([1, 2, 3].map(() => hit(k, 3, 1000, 0))).toEqual([true, true, true]);
    expect(hit(k, 3, 1000, 10)).toBe(false);
    expect(hit(k, 3, 1000, 1001)).toBe(true);
  });
});

describe("menu options", () => {
  it("parses the text format both ways", async () => {
    const { parseOptionsText, optionsToText } = await import("@/lib/options");
    const r = parseOptionsText("ความหวาน* : หวานปกติ | หวานน้อย | ไม่หวาน\nท็อปปิ้ง+ : ไข่มุก +10 | วิปครีม +15.5 | ไม่ใส่น้ำแข็ง -5");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.groups[0]).toMatchObject({ name: "ความหวาน", required: true, multi: false });
    expect(r.groups[1]).toMatchObject({ name: "ท็อปปิ้ง", required: false, multi: true });
    expect(r.groups[1].choices).toEqual([{ name: "ไข่มุก", delta: 1000 }, { name: "วิปครีม", delta: 1550 }, { name: "ไม่ใส่น้ำแข็ง", delta: -500 }]);
    expect(parseOptionsText(optionsToText(r.groups))).toEqual(r);
  });

  it("rejects broken text with a reason", async () => {
    const { parseOptionsText } = await import("@/lib/options");
    for (const bad of ["ไม่มีโคลอน", "หวาน : ", "หวาน : a | a", "หวาน : a\nหวาน : b", ": a"]) expect(parseOptionsText(bad).ok).toBe(false);
    expect(parseOptionsText("").ok && true).toBe(true); // empty = no options
  });

  it("resolves picks to a price change and a label", async () => {
    const { parseOptionsText, resolvePicks, OptionError } = await import("@/lib/options");
    const r = parseOptionsText("หวาน* : ปกติ | น้อย\nท็อปปิ้ง+ : ไข่มุก +10 | วิป +15");
    if (!r.ok) throw new Error("parse");
    expect(resolvePicks(r.groups, [{ group: "หวาน", choice: "น้อย" }, { group: "ท็อปปิ้ง", choice: "วิป" }, { group: "ท็อปปิ้ง", choice: "ไข่มุก" }]))
      .toEqual({ delta: 2500, label: "น้อย · ไข่มุก · วิป" });
    expect(() => resolvePicks(r.groups, [])).toThrow(OptionError); // required group missing
    expect(() => resolvePicks(r.groups, [{ group: "หวาน", choice: "ปกติ" }, { group: "หวาน", choice: "น้อย" }])).toThrow(OptionError); // two of a single group
    expect(() => resolvePicks(r.groups, [{ group: "หวาน", choice: "x" }])).toThrow(OptionError); // unknown
    expect(() => resolvePicks([], [{ group: "a", choice: "b" }])).toThrow(OptionError);
    expect(resolvePicks([], [])).toEqual({ delta: 0, label: "" });
  });
});

import { foodIcon, iconForItem } from "@/lib/foodIcon";

describe("food icons", () => {
  const cats = [
    { id: "c1", name: "ข้าวจานเดียว", station: "KITCHEN" },
    { id: "c2", name: "เครื่องดื่ม", station: "BAR" },
    { id: "c3", name: "อาหารเพิ่มเติม", station: "KITCHEN" },
  ];
  it("category name decides first", () => {
    expect(foodIcon("เครื่องดื่ม")).toBe("cup");
    expect(foodIcon("ของหวาน")).toBe("dessert");
    expect(foodIcon("ก๋วยเตี๋ยว")).toBe("noodle");
    expect(foodIcon("ข้าวจานเดียว")).toBe("rice");
    expect(foodIcon("อื่น ๆ", "BAR")).toBe("cup");
  });
  it("food names that contain drink words stay food", () => {
    for (const name of ["น้ำปลาพริก", "น้ำข้นคลุกข้าว", "น้ำพริกกะปิ", "ตำน้ำตก", "ชามใหญ่"]) {
      const k = iconForItem({ name, categoryId: "c3" }, cats);
      expect(k, name).not.toBe("cup");
    }
    expect(iconForItem({ name: "ขนมจีนน้ำยา", categoryId: "c3" }, cats)).toBe("noodle");
  });
  it("clear dish words still pick their picture", () => {
    expect(iconForItem({ name: "ผัดไทยกุ้งสด", categoryId: "c3" }, cats)).toBe("noodle");
    for (const n of ["ชามเส้นหมี่", "เส้นหมี่", "เส้นใหญ่", "เส้นเล็ก"]) expect(iconForItem({ name: n, categoryId: "c3" }, cats), n).toBe("noodle");
    expect(iconForItem({ name: "บัวลอยไข่หวาน", categoryId: "c3" }, cats)).toBe("dessert");
    expect(iconForItem({ name: "ชาไทยเย็น", categoryId: "c3" }, cats)).toBe("cup");
  });
  it("category beats the dish name, then station, then a bowl", () => {
    expect(iconForItem({ name: "ข้าวผัด", categoryId: "c2" }, cats)).toBe("cup");
    expect(iconForItem({ name: "อะไรสักอย่าง", categoryId: null, station: "BAR" }, cats)).toBe("cup");
    expect(iconForItem({ name: "อะไรสักอย่าง", categoryId: null }, cats)).toBe("rice");
  });
});

describe("category pill icons", () => {
  it("keeps an icon only where no other category has the same one", () => {
    const ids = distinctIconIds([
      { id: "a", name: "จานเดียว" }, { id: "b", name: "กับข้าว" }, { id: "c", name: "อาหาร" },
      { id: "d", name: "ของหวาน" }, { id: "e", name: "เครื่องดื่ม" },
    ]);
    expect(ids.has("d")).toBe(true);
    expect(ids.has("e")).toBe(true);
    for (const x of ["a", "b", "c"]) expect(ids.has(x)).toBe(false);
  });
});

describe("kitchen-only role", () => {
  it("works in the shop but not the booths, and may open only the queue", async () => {
    expect(canWorkIn("KITCHEN", "SHOP")).toBe(true);
    expect(canWorkIn("KITCHEN", "EVENT")).toBe(false);
    expect(kitchenMayOpen("/shop/kitchen")).toBe(true);
    expect(kitchenMayOpen("/api/live/kitchen")).toBe(true);
    expect(kitchenMayOpen("/shop")).toBe(false);
    expect(kitchenMayOpen("/api/live/pos")).toBe(false);
    const t = await signSession("STAFF", "s".repeat(32), 1_000_000, { id: "k1", name: "ครัว", area: "KITCHEN" });
    expect(await verifySessionFull(t, "s".repeat(32), 1_000_000)).toEqual({ role: "STAFF", area: "KITCHEN", staffId: "k1", name: "ครัว" });
  });
});

import { ICON_GROUPS, ICON_LABELS, isIconKey } from "@/lib/menuIcons";
import { ICON_ART } from "@/components/menuIconArt";

describe("picked icons", () => {
  const cats = [{ id: "c1", name: "เครื่องดื่ม", station: "BAR", icon: "beer-bottle" }, { id: "c2", name: "จานเดียว", station: "KITCHEN" }];
  it("a dish's own pick beats its category's, which beats the guess", () => {
    expect(iconForItem({ name: "ช้าง", icon: "beer-bucket", categoryId: "c1" }, cats)).toBe("beer-bucket");
    expect(iconForItem({ name: "สิงห์", categoryId: "c1" }, cats)).toBe("beer-bottle");
    expect(iconForItem({ name: "ข้าวผัด", categoryId: "c2" }, cats)).toBe("rice");
    expect(foodIcon("เครื่องดื่ม", "BAR", "ice-bucket")).toBe("ice-bucket");
  });
  it("ignores a key it does not know", () => {
    expect(iconForItem({ name: "ข้าวผัด", icon: "nope", categoryId: "c2" }, cats)).toBe("rice");
    expect(foodIcon("เครื่องดื่ม", null, "nope")).toBe("cup");
  });
  it("shows a picked category icon even when another category looks alike", () => {
    const ids = distinctIconIds([{ id: "a", name: "จานเดียว", icon: "pizza" }, { id: "b", name: "กับข้าว" }, { id: "c", name: "อาหาร" }]);
    expect(ids.has("a")).toBe(true);
    expect(ids.has("b")).toBe(false);
  });
  it("every listed icon has a label and a drawing (the four classic ones are in icons.tsx), and no key is listed twice", () => {
    const listed = ICON_GROUPS.flatMap((g) => g.keys);
    expect(new Set(listed).size).toBe(listed.length);
    for (const k of listed) {
      expect(isIconKey(k), k).toBe(true);
      if (!["rice", "noodle", "cup", "dessert"].includes(k)) expect(ICON_ART[k], k).toBeTruthy();
    }
    expect(Object.keys(ICON_LABELS).sort()).toEqual([...listed].sort());
    expect(isIconKey("constructor")).toBe(false);
  });
});
