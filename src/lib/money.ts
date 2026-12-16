/** Integer satang <-> display helpers. 1 THB = 100 satang. */

/** 12500 -> "125", 12550 -> "125.50" (no currency symbol, thousands separated). */
export function baht(satang: number): string {
  const whole = satang % 100 === 0;
  return (satang / 100).toLocaleString("th-TH", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

/** Always two decimals - for receipts, where columns must line up. */
export function bahtFixed(satang: number): string {
  return (satang / 100).toLocaleString("th-TH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Parse what a person typed ("125", "125.5", "1,250.75") into satang without
 * going through a float. Returns null for anything that is not a plain,
 * non-negative amount with at most two decimals.
 */
export function parseBaht(input: string): number | null {
  const s = input.replace(/[,\s฿]/g, "");
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const frac = (m[2] ?? "").padEnd(2, "0");
  return Number(m[1]) * 100 + Number(frac);
}

/** satang -> text for an <input> ("125" / "125.5"), the inverse of parseBaht. */
export function satangToInput(satang: number): string {
  if (satang % 100 === 0) return String(satang / 100);
  return (satang / 100).toFixed(2).replace(/0$/, "");
}
