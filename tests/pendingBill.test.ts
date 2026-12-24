import { describe, expect, it } from "vitest";
import { claimOnce, idFor, orphan } from "@/lib/pendingBill";

describe("pending booth bill (lost answer)", () => {
  it("A2.1: the same submission is taken out of the cart only once", () => {
    const s = new Set<string>();
    expect(claimOnce(s, "a")).toBe(true);
    expect(claimOnce(s, "a")).toBe(false);
    expect(claimOnce(s, "b")).toBe(true);
  });
  it("A1: the same cart reuses the unsettled id", () => {
    expect(idFor({ fp: "x", id: "old", snap: 1 }, "x", () => "new")).toBe("old");
  });
  it("A2: after the cart is cleared, an identical new order gets a fresh id", () => {
    const o = orphan({ fp: "x", id: "old", snap: 1 }, []);
    expect(o.cur).toBeNull();
    expect(o.orphans).toEqual([{ id: "old", snap: 1 }]);
    expect(idFor(o.cur, "x", () => "new")).toBe("new");
  });
  it("clearing with nothing unsettled changes nothing", () => {
    expect(orphan(null, [{ id: "k", snap: 1 }]).orphans).toHaveLength(1);
  });
});
