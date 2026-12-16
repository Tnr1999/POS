"use client";

import { IconMinus, IconPlus } from "./icons";

const KEY = "grid h-11 w-11 place-items-center rounded-full border border-bd bg-slip active:scale-95 transition-transform disabled:opacity-35";

/** [−] 2 [+]  with 44px square targets. `min` 0 lets the minus remove the line. */
export function Stepper({ value, onChange, min = 0, max = 99, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="inline-flex items-center gap-1" role="group" aria-label={label}>
      <button type="button" className={KEY} onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={`ลด ${label}`}>
        <IconMinus width={18} height={18} />
      </button>
      <span className="num display min-w-8 text-center text-lg font-semibold" aria-live="polite">{value}</span>
      <button type="button" className={KEY} onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`เพิ่ม ${label}`}>
        <IconPlus width={18} height={18} />
      </button>
    </div>
  );
}
