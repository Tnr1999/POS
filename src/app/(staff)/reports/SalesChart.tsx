import { baht } from "@/lib/money";
import { addDays } from "@/server/reports";

type Point = { label: string; count: number; total: number };

/** Plain SVG bars - no chart library, no client JS, prints cleanly. */
export function SalesChart({ series, hourly, from, to }: { series: Point[]; hourly: boolean; from: string; to: string }) {
  const byLabel = new Map(series.map((s) => [s.label, s]));
  let labels: string[];
  if (hourly) {
    const hs = series.map((s) => Number(s.label));
    const [lo, hi] = [Math.min(...hs), Math.max(...hs)];
    labels = Array.from({ length: hi - lo + 1 }, (_, i) => String(lo + i).padStart(2, "0"));
  } else {
    labels = [];
    for (let d = from; d <= to; d = addDays(d, 1)) labels.push(d);
  }
  const points = labels.map((l) => byLabel.get(l) ?? { label: l, count: 0, total: 0 });
  const max = Math.max(1, ...points.map((p) => p.total));
  const W = 640, H = 210, padL = 4, padB = 22, padT = 22;
  const slot = (W - padL) / points.length;
  const barW = Math.max(2, Math.min(34, slot * 0.68));
  const every = Math.ceil(points.length / 14);
  const peak = points.reduce((a, b) => (b.total > a.total ? b : a));

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`กราฟยอดขาย สูงสุด ${hourly ? peak.label + ":00 น." : peak.label} ${baht(peak.total)} บาท`}>
        <line x1="0" x2={W} y1={H - padB} y2={H - padB} stroke="var(--color-line)" strokeWidth="1" />
        {points.map((p, i) => {
          const h = (p.total / max) * (H - padB - padT);
          const x = padL + i * slot + (slot - barW) / 2;
          return (
            <g key={p.label}>
              <title>{`${hourly ? p.label + ":00" : p.label} · ${p.count} บิล · ฿${baht(p.total)}`}</title>
              {p.total > 0 && <rect x={x} y={H - padB - h} width={barW} height={h} fill={p === peak ? "var(--color-accent)" : "color-mix(in srgb, var(--color-booth) 30%, var(--color-slip))"} stroke="var(--color-bd)" strokeWidth="2" rx="5" />}
              {p.total > 0 && points.length <= 16 && (
                <text x={x + barW / 2} y={H - padB - h - 5} textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--color-ink-soft)" fontFamily="var(--font-sans)">{baht(p.total)}</text>
              )}
              {i % every === 0 && (
                <text x={x + barW / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="var(--color-ink-faint)" fontFamily="var(--font-sans)">
                  {hourly ? p.label : Number(p.label.slice(8))}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="num text-sm text-ink-faint">
        {hourly ? "ชั่วโมงของวัน" : "วันที่"} · แท่งสีส้ม = {hourly ? "ช่วงที่ขายดีที่สุด" : "วันที่ขายดีที่สุด"} (฿{baht(peak.total)})
      </figcaption>
    </figure>
  );
}
