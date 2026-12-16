"use client";

import { IconMinus, IconPlus } from "./icons";

/** − 2 +  with 44px targets. `min` 0 lets the minus remove the line. */
export function Stepper({ value, onChange, min = 0, max = 99, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="inline-flex items-center rounded-md border-[1.5px] border-ink" role="group" aria-label={label}>
      <button type="button" className="grid h-11 w-11 place-items-center disabled:opacity-35" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={`ลด ${label}`}>
        <IconMinus width={18} height={18} />
      </button>
      <span className="num display min-w-8 text-center text-lg" aria-live="polite">{value}</span>
      <button type="button" className="grid h-11 w-11 place-items-center disabled:opacity-35" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`เพิ่ม ${label}`}>
        <IconPlus width={18} height={18} />
      </button>
    </div>
  );
}
