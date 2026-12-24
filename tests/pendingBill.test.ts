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

import { withoutBill } from "@/lib/cartBill";
import { forgetBooked } from "@/lib/pendingBill";

describe("forgetting a booked bill in the tab's stored memory (G1-G3)", () => {
  const A = [{ menuItemId: "x", qty: 2, picks: [] as { group: string; choice: string }[] }];
  const cart = (q: number) => ({ "x|": { itemId: "x", picks: [], qty: q } });
  type C = Record<string, { itemId: string; picks: never[]; qty: number }>;
  const strip = (c: unknown, l: typeof A) => withoutBill(c as never, l);
  const has = (c: unknown) => Object.values(c as C).some((v) => v.qty > 0);
  const run = (pend: object | null, cartV: object | null, id = "A") => forgetBooked(pend ? JSON.stringify(pend) : null, cartV ? JSON.stringify(cartV) : null, id, A, strip, has);

  it("G1: the stored pending sale is the booked bill -> pending forgotten and its lines leave the stored cart", () => {
    const r = run({ cur: { id: "A" }, orphans: [] }, cart(2));
    expect(r).toEqual({ pend: null, cart: null });
  });
  it("G1: items added on top of the bill stay", () => {
    const r = run({ cur: { id: "A" }, orphans: [] }, cart(3));
    expect(JSON.parse(r.cart as string)["x|"].qty).toBe(1);
    expect(r.pend).toBeNull();
  });
  it("G1: orphans are kept when the current bill goes", () => {
    const r = run({ cur: { id: "A" }, orphans: [{ id: "O" }] }, cart(2));
    expect(JSON.parse(r.pend as string)).toEqual({ cur: null, orphans: [{ id: "O" }] });
  });
  it("G2/G3: the stored pending sale is another bill (next customer) -> the stored cart is not touched", () => {
    const r = run({ cur: { id: "B" }, orphans: [] }, cart(2));
    expect(r).toEqual({ pend: undefined, cart: undefined });
  });
  it("G3: nothing pending stored (cart cleared, next customer typed the same order) -> cart untouched", () => {
    const r = run(null, cart(2));
    expect(r).toEqual({ pend: undefined, cart: undefined });
    const r2 = run({ cur: null, orphans: [{ id: "A" }] }, cart(2));
    expect(r2.cart).toBeUndefined();
    expect(r2.pend).toBeNull(); // the booked bill leaves the orphans, nothing else was stored
  });
  it("only the booked bill leaves the orphans", () => {
    const r = run({ cur: { id: "B" }, orphans: [{ id: "A" }, { id: "O" }] }, cart(2));
    expect(JSON.parse(r.pend as string)).toEqual({ cur: { id: "B" }, orphans: [{ id: "O" }] });
    expect(r.cart).toBeUndefined();
  });
  it("garbage in storage changes nothing", () => {
    expect(forgetBooked("{nope", "[]", "A", A, strip, has)).toEqual({ pend: undefined, cart: undefined });
  });
  it("random: a booked bill never takes anything from a different customer's stored cart", () => {
    for (let i = 0; i < 1200; i++) {
      const other = Math.random() < 0.5 ? null : { id: "B" };
      const q = 1 + Math.floor(Math.random() * 4);
      const r = run(other ? { cur: other, orphans: Math.random() < 0.5 ? [{ id: "A" }] : [] } : null, cart(q));
      expect(r.cart).toBeUndefined();
    }
  });
});
