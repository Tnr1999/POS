import { describe, expect, it } from "vitest";
import { lineKey, withoutBill } from "@/lib/cartBill";

describe("withoutBill", () => {
  const cart = { [lineKey("beer", [])]: { itemId: "beer", picks: [], qty: 1 }, [lineKey("water", [])]: { itemId: "water", picks: [], qty: 1 } };
  it("takes a paid bill out and keeps what was added after", () => {
    const next = withoutBill(cart, [{ menuItemId: "beer", qty: 1, picks: [] }]);
    expect(Object.keys(next)).toEqual([lineKey("water", [])]);
  });
  it("lowers a quantity instead of removing the line, and ignores lines already gone", () => {
    const c = { [lineKey("beer", [])]: { itemId: "beer", picks: [], qty: 3 } };
    expect(withoutBill(c, [{ menuItemId: "beer", qty: 1, picks: [] }, { menuItemId: "x", qty: 1, picks: [] }])[lineKey("beer", [])].qty).toBe(2);
  });
  it("an emptied cart stays empty", () => { expect(withoutBill({}, [{ menuItemId: "beer", qty: 1, picks: [] }])).toEqual({}); });
});

describe("withoutBill on a stored cart (D1)", () => {
  it("keeps what the next customer added and drops the paid bill", () => {
    const k = lineKey("beer", []);
    const w = lineKey("water", []);
    const stored = { [k]: { itemId: "beer", picks: [], qty: 2 }, [w]: { itemId: "water", picks: [], qty: 1 } };
    const left = withoutBill(stored, [{ menuItemId: "beer", qty: 2, picks: [] }]);
    expect(Object.values(left).some((l) => l.qty > 0 && l.itemId === "beer")).toBe(false);
    expect(left[w].qty).toBe(1);
  });
});
