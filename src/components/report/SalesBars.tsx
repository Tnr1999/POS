"use client";

import { useState } from "react";
import { baht } from "@/lib/money";

export type Point = { label: string; count: number; total: number };

/**
 * Bars made of plain HTML (not a scaled SVG) so the numbers keep a real 11–12px size on a phone.
 * Tap or focus a bar to read its hour/day, bills and total; the strongest bar is dark, the rest are one soft colour.
 */
export function SalesBars({ points, hourly }: { points: Point[]; hourly: boolean }) {
  const max = Math.max(1, ...points.map((p) => p.total));
  const peak = points.reduce((a, b) => (b.total > a.total ? b : a));
  const [sel, setSel] = useState<string | null>(null);
  const shown = points.find((p) => p.label === sel) ?? peak;
  const name = (p: Point) => (hourly ? `${p.label}:00 น.` : `วันที่ ${Number(p.label.slice(8))}/${Number(p.label.slice(5, 7))}`);
  const dense = points.length > 8;
  // tap or drag anywhere in the chart: the bar is found from the x position, so narrow bars are no harder to hit
  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.min(points.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * points.length)));
    setSel(points[i].label);
  };

  return (
    <figure>
      <p className="num mb-3 text-base" aria-live="polite">
        <span className="font-semibold">{name(shown)}</span>
        <span className="text-ink-soft"> · {shown.count} บิล · </span>
        <span className="font-semibold">฿{baht(shown.total)}</span>
        {shown === peak && sel === null && <span className="text-sm text-ink-faint"> · สูงสุด</span>}
      </p>
      <div
        className="flex h-40 touch-pan-y items-end gap-px sm:gap-1"
        onPointerDown={pick} onPointerMove={(e) => { if (e.buttons > 0 || e.pointerType === "touch") pick(e); }}
        role="group" aria-label={`กราฟยอดขาย สูงสุด ${name(peak)} ${baht(peak.total)} บาท`}>
        {points.map((p) => (
          <button
            key={p.label} type="button" onClick={() => setSel(p.label)} onFocus={() => setSel(p.label)}
            className="group flex h-full min-w-0 flex-1 items-end justify-center"
            aria-label={`${name(p)} ${p.count} บิล ${baht(p.total)} บาท`} aria-pressed={shown === p}
          >
            <span
              className={`block w-full max-w-9 rounded-t-[3px] ${p === shown ? "bg-ink" : p === peak ? "bg-ink-soft" : "bg-ink-faint/40 group-hover:bg-ink-faint/70"}`}
              style={{ height: p.total > 0 ? `${Math.max(3, (p.total / max) * 100)}%` : "2px", opacity: p.total > 0 ? 1 : 0.3 }}
            />
          </button>
        ))}
      </div>
      <div className="flex gap-px border-t border-line pt-1 sm:gap-1" aria-hidden="true">
        {points.map((p, i) => (
          <span key={p.label} className={`num min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-xs text-ink-faint ${!dense || i % 3 === 0 ? "" : i % 2 === 0 ? "max-sm:invisible" : "max-lg:invisible"}`}>
            {hourly ? p.label : Number(p.label.slice(8))}
          </span>
        ))}
      </div>
      <figcaption className="num mt-2 text-sm text-ink-faint">{hourly ? "ชั่วโมงของวัน" : "วันที่"} · แตะแท่งเพื่อดูยอด</figcaption>
    </figure>
  );
}
