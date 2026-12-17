"use client";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "⌫"] as const;
type Key = (typeof KEYS)[number] | ".";
/** On-screen number pad, so cash can be keyed in without the phone keyboard covering the sheet. */
export function Keypad({ value, onChange, allowDot }: { value: string; onChange: (v: string) => void; /** the "00" key becomes "." (for amounts with satang) */ allowDot?: boolean }) {
  const press = (k: Key) => {
    if (k === "⌫") return onChange(value.slice(0, -1));
    if (k === ".") return value.includes(".") ? undefined : onChange(value === "" ? "0." : value + ".");
    const next = (value === "0" ? "" : value) + k;
    if (/^0+$/.test(next) || next.replace(/\D/g, "").length > 7 || /\.\d{3,}$/.test(next)) return;
    onChange(next);
  };
  return (
    <div className="mt-1.5 grid grid-cols-3 gap-1.5 md:mt-0 md:gap-2 short:col-start-2 short:row-span-2 short:row-start-1 short:mt-0 short:gap-1" role="group" aria-label="แป้นตัวเลข">
      {KEYS.map((key) => {
        const k: Key = allowDot && key === "00" ? "." : key;
        return (
          <button key={key} type="button" className="btn num !min-h-[2.8rem] text-2xl font-semibold md:!min-h-14 short:!min-h-11 short:!text-xl" onClick={() => press(k)} aria-label={k === "⌫" ? "ลบ" : k === "." ? "จุดทศนิยม" : k}>{k}</button>
        );
      })}
    </div>
  );
}
