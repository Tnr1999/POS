type Pick = { group: string; choice: string };
type Cart = Record<string, { itemId: string; picks: Pick[]; qty: number }>;

export const lineKey = (itemId: string, picks: Pick[]) => `${itemId}|${picks.map((p) => `${p.group}=${p.choice}`).sort().join(",")}`;

/** Take a bill's lines out of the cart: what was already paid must not be charged again (items added later stay). */
export function withoutBill(cart: Cart, bill: { menuItemId: string; qty: number; picks: Pick[] }[]): Cart {
  const next: Cart = { ...cart };
  for (const b of bill) {
    const k = lineKey(b.menuItemId, b.picks);
    const cur = next[k];
    if (!cur) continue;
    const q = cur.qty - b.qty;
    if (q > 0) next[k] = { ...cur, qty: q }; else delete next[k];
  }
  return next;
}
