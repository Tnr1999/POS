"use client";

import { useState } from "react";
import { Kind } from "@/components/FoodIcon";
import { ICON_GROUPS, ICON_LABELS } from "@/lib/menuIcons";

/**
 * Pick a picture from a grid (bottles, buckets, glasses, food ...). Posts its key as `name`; "" means "no pick".
 * `fallback` is the picture shown for "no pick" (what the app would use on its own) so the owner sees what they get.
 */
export function IconPicker({ name = "icon", value, onChange, emptyLabel, fallback, label, hint }: {
  name?: string;
  value: string;
  onChange: (v: string) => void;
  emptyLabel: string;
  fallback: string;
  label: string;
  hint?: string;
}) {
  const [open, setOpen] = useState(false);
  const shown = value || fallback;
  const cell = (key: string, text: string, on: boolean, pick: string) => (
    <button
      key={`${pick}|${key}`} type="button" aria-pressed={on} onClick={() => { onChange(pick); setOpen(false); }}
      className={`flex min-h-[3.75rem] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-center text-[0.6875rem] leading-tight ring-1 transition-colors ${on ? "bg-brand-wash font-semibold text-brand-deep ring-brand" : "bg-slip text-ink-soft ring-line hover:text-ink"}`}
    >
      <Kind kind={key} width={24} height={24} />
      <span className="line-clamp-2">{text}</span>
    </button>
  );
  return (
    <div>
      <p className="label">{label}</p>
      <input type="hidden" name={name} value={value} />
      <button type="button" className="field flex w-full items-center gap-3 text-left" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-paper-deep text-ink"><Kind kind={shown} width={22} height={22} /></span>
        <span className="min-w-0 flex-1 truncate">{value ? ICON_LABELS[value] ?? value : emptyLabel}</span>
        <span className="text-sm text-ink-faint">{open ? "ปิด" : "เปลี่ยน"}</span>
      </button>
      {hint && <p className="mt-1 text-sm text-ink-soft">{hint}</p>}
      {open && (
        <div className="mt-2 space-y-3 rounded-2xl bg-paper-deep p-3" role="group" aria-label={label}>
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">{cell(fallback, emptyLabel, value === "", "")}</div>
          {ICON_GROUPS.map((g) => (
            <section key={g.title}>
              <h4 className="mb-1.5 text-xs font-semibold text-ink-faint">{g.title}</h4>
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">{g.keys.map((k) => cell(k, ICON_LABELS[k], value === k, k))}</div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
