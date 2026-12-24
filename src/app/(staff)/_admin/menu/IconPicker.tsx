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
  const [all, setAll] = useState(false);
  const flat = ICON_GROUPS.flatMap((g) => g.keys);
  const SHOWN = 7;
  // the short row: the pick comes first, so the current choice is always in view
  const head = [...(value && flat.includes(value) ? [value] : []), ...flat.filter((k) => k !== value)].slice(0, SHOWN);
  const rest = flat.length - head.length;
  const cell = (key: string, text: string, on: boolean, pick: string) => (
    <button
      key={`${pick}|${key}`} type="button" aria-pressed={on} onClick={() => onChange(pick)}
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
      {hint && <p className="mb-2 text-sm text-ink-soft">{hint}</p>}
      {!all && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
          <button type="button" aria-pressed={value === ""} aria-label={emptyLabel} title={emptyLabel} onClick={() => onChange("")} className={`grid h-11 w-11 place-items-center rounded-xl ring-1 transition-colors ${value === "" ? "bg-brand-wash text-brand-deep ring-brand" : "bg-paper-deep text-ink-soft ring-transparent hover:text-ink"}`}><Kind kind={fallback} width={22} height={22} /></button>
          {head.map((k) => (
            <button key={k} type="button" aria-pressed={value === k} aria-label={ICON_LABELS[k] ?? k} title={ICON_LABELS[k] ?? k} onClick={() => onChange(k)} className={`grid h-11 w-11 place-items-center rounded-xl ring-1 transition-colors ${value === k ? "bg-brand-wash text-brand-deep ring-brand" : "bg-paper-deep text-ink-soft ring-transparent hover:text-ink"}`}><Kind kind={k} width={22} height={22} /></button>
          ))}
          {rest > 0 && <button type="button" onClick={() => setAll(true)} aria-label={`ดูไอคอนทั้งหมด อีก ${rest}`} className="num min-h-11 whitespace-nowrap rounded-xl px-3 text-sm font-semibold text-ink-soft ring-1 ring-line-strong hover:text-ink">+{rest}</button>}
        </div>
      )}
      {all && (
        <div className="mt-2 max-h-[18rem] space-y-3 overflow-y-auto overscroll-contain rounded-2xl bg-paper-deep p-3" role="group" aria-label={label}>
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">{cell(fallback, emptyLabel, value === "", "")}</div>
          {ICON_GROUPS.map((g) => (
            <section key={g.title}>
              <h4 className="mb-1.5 text-xs font-semibold text-ink-faint">{g.title}</h4>
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">{g.keys.map((k) => cell(k, ICON_LABELS[k], value === k, k))}</div>
            </section>
          ))}
        </div>
      )}
      {all && <button type="button" className="mt-2 min-h-11 text-sm font-semibold text-brand-deep underline underline-offset-2" onClick={() => setAll(false)}>ย่อไอคอน</button>}
    </div>
  );
}
