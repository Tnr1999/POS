"use client";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "⌫"] as const;
/** On-screen number pad, so cash can be keyed in without the phone keyboard covering the sheet. */
export function Keypad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const press = (k: (typeof KEYS)[number]) => {
    if (k === "⌫") return onChange(value.slice(0, -1));
    const next = (value === "0" ? "" : value) + k;
    if (/^0+$/.test(next) || next.replace(/\D/g, "").length > 7) return;
    onChange(next);
  };
  return (
    <div className="mt-2 grid grid-cols-3 gap-1.5 md:mt-0 md:gap-2" role="group" aria-label="แป้นตัวเลข">
      {KEYS.map((k) => (
        <button key={k} type="button" className="btn num !min-h-[2.8rem] text-2xl font-semibold md:!min-h-14" onClick={() => press(k)} aria-label={k === "⌫" ? "ลบ" : k}>{k}</button>
      ))}
    </div>
  );
}
