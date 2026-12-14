import { describe, expect, it } from "vitest";
import { baht, parseBaht, satangToInput } from "@/lib/money";
import { calcTotals } from "@/lib/totals";
import { crc16, normalizePromptPayId, promptPayPayload } from "@/lib/promptpay";
import { canAccess, passwordMatches, signSession, verifySession } from "@/lib/auth";
import { hit } from "@/lib/rateLimit";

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
    expect(calcTotals({ lines })).toEqual({ subtotal: 13500, discount: 0, serviceAmount: 0, vatAmount: 0, total: 13500 });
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
  it("VAT included: total unchanged, VAT extracted", () => {
    const t = calcTotals({ lines, vatBp: 700, vatIncluded: true });
    expect(t.total).toBe(13500);
    expect(t.vatAmount).toBe(Math.round((13500 * 700) / 10700));
  });
  it("VAT excluded: VAT added on top of service", () => {
    const t = calcTotals({ lines, serviceBp: 1000, vatBp: 700, vatIncluded: false });
    expect(t.serviceAmount).toBe(1350);
    expect(t.vatAmount).toBe(Math.round(((13500 + 1350) * 700) / 10000));
    expect(t.total).toBe(13500 + 1350 + t.vatAmount);
  });
  it("components always add back up to the total", () => {
    for (const serviceBp of [0, 500, 1000]) {
      for (const vatBp of [0, 700]) {
        const t = calcTotals({ lines, discount: 333, serviceBp, vatBp, vatIncluded: false });
        expect(t.subtotal - t.discount + t.serviceAmount + t.vatAmount).toBe(t.total);
      }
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

describe("rateLimit", () => {
  it("allows up to the limit then blocks, then recovers", () => {
    const k = "t-" + Math.random();
    expect([1, 2, 3].map(() => hit(k, 3, 1000, 0))).toEqual([true, true, true]);
    expect(hit(k, 3, 1000, 10)).toBe(false);
    expect(hit(k, 3, 1000, 1001)).toBe(true);
  });
});
