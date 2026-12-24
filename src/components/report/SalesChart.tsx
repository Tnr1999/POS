import { DAY_STARTS_AT, addDays } from "@/server/reports";
import { SalesBars, type Point } from "./SalesBars";

/** Fills in the empty hours/days, then hands the bars to the (client) chart that handles taps. */
export function SalesChart({ series, hourly, from, to }: { series: Point[]; hourly: boolean; from: string; to: string }) {
  const byLabel = new Map(series.map((s) => [s.label, s]));
  let labels: string[];
  if (hourly) {
    // hours run in shop order: the day starts at DAY_STARTS_AT, so 00 and 01 come last
    const pos = (h: number) => (h - DAY_STARTS_AT + 24) % 24;
    const ps = series.map((s) => pos(Number(s.label)));
    const [lo, hi] = [Math.min(...ps), Math.max(...ps)];
    labels = Array.from({ length: hi - lo + 1 }, (_, i) => String((lo + i + DAY_STARTS_AT) % 24).padStart(2, "0"));
  } else {
    labels = [];
    for (let d = from; d <= to; d = addDays(d, 1)) labels.push(d);
  }
  const points = labels.map((l) => byLabel.get(l) ?? { label: l, count: 0, total: 0 });
  return <SalesBars points={points} hourly={hourly} />;
}
