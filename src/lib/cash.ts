/** Notes and coins (in baht) a cashier hands back, largest first. */
export const CHANGE_DENOMS = [1000, 500, 100, 50, 20, 10, 5, 2, 1] as const;

/** Break a change amount (satang) into notes/coins. `rest` is any sub-baht remainder (satang). */
export function changeBreakdown(satang: number): { parts: { value: number; count: number }[]; rest: number } {
  let baht = Math.floor(Math.max(0, satang) / 100);
  const rest = Math.max(0, satang) - baht * 100;
  const parts: { value: number; count: number }[] = [];
  for (const d of CHANGE_DENOMS) {
    const count = Math.floor(baht / d);
    if (count > 0) { parts.push({ value: d, count }); baht -= count * d; }
  }
  return { parts, rest };
}
