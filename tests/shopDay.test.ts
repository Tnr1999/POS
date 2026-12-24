import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTicket } from "@/lib/boothOffline";
import { DAY_STARTS_AT, shopDayOf } from "@/lib/shopDay";

describe("the shop day on screens", () => {
  it("one value, starts at 02:00 Bangkok time", () => {
    expect(DAY_STARTS_AT).toBe(2);
    const t = (iso: string) => shopDayOf(new Date(iso).getTime());
    expect(t("2026-12-24T18:59:00Z")).toBe("2026-12-24"); // 01:59 on the 25th
    expect(t("2026-12-24T19:00:00Z")).toBe("2026-12-25"); // 02:00
    expect(t("2026-12-24T16:59:00Z")).toBe("2026-12-24"); // 23:59
    expect(t("2026-12-24T17:00:00Z")).toBe("2026-12-24"); // 00:00 is still the 24th
  });
});

describe("offline ticket numbers across midnight", () => {
  const store = new Map<string, string>();
  beforeEach(() => vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }));
  afterEach(() => { vi.unstubAllGlobals(); store.clear(); });
  it("two before midnight and one after are 2-01, 2-02, 2-03 (same shop day)", () => {
    const day = (iso: string) => shopDayOf(new Date(iso).getTime());
    expect(nextTicket("b1", 2, day("2026-12-24T16:50:00Z"))).toBe("2-01"); // 23:50
    expect(nextTicket("b1", 2, day("2026-12-24T16:58:00Z"))).toBe("2-02"); // 23:58
    expect(nextTicket("b1", 2, day("2026-12-24T17:05:00Z"))).toBe("2-03"); // 00:05
    expect(nextTicket("b1", 2, day("2026-12-24T19:01:00Z"))).toBe("2-01"); // 02:01 is a new day
  });
});
