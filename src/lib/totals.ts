export type TotalsInput = {
  lines: { price: number; qty: number }[];
  /** satang taken off the subtotal; clamped to [0, subtotal] */
  discount?: number;
  /** basis points: 1000 = 10 % */
  serviceBp?: number;
};

export type Totals = {
  subtotal: number;
  discount: number;
  serviceAmount: number;
  total: number;
};

/**
 * The one place a bill is calculated. Everything is integer satang and each
 * step rounds exactly once, so the receipt always adds up to the total.
 *
 *   subtotal - discount + service = total
 */
export function calcTotals(input: TotalsInput): Totals {
  const subtotal = input.lines.reduce((sum, l) => sum + l.price * l.qty, 0);
  const discount = Math.min(Math.max(Math.trunc(input.discount ?? 0), 0), subtotal);
  const afterDiscount = subtotal - discount;
  const serviceAmount = Math.round((afterDiscount * (input.serviceBp ?? 0)) / 10000);
  return { subtotal, discount, serviceAmount, total: afterDiscount + serviceAmount };
}
