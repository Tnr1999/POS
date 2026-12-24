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
    const o = orphan({ fp: "x", id: "old", snap: 1 }, [], 5);
    expect(o.cur).toBeNull();
    expect(o.orphans).toEqual([{ id: "old", fp: "x", snap: 1, at: 5 }]);
    expect(idFor(o.cur, "x", () => "new")).toBe("new");
  });
  it("clearing with nothing unsettled changes nothing", () => {
    expect(orphan(null, [{ id: "k", fp: "z", snap: 1, at: 1 }]).orphans).toHaveLength(1);
  });
});

import { sameCart } from "@/lib/cartBill";
describe("sameCart (undo vs a new identical order)", () => {
  const cart = { "a|": { itemId: "a", picks: [], qty: 2 } };
  it("matches the same lines", () => { expect(sameCart(cart, [{ menuItemId: "a", qty: 2, picks: [] }])).toBe(true); });
  it("differs on quantity or on extra lines", () => {
    expect(sameCart(cart, [{ menuItemId: "a", qty: 1, picks: [] }])).toBe(false);
    expect(sameCart(cart, [{ menuItemId: "a", qty: 2, picks: [] }, { menuItemId: "b", qty: 1, picks: [] }])).toBe(false);
  });
});
