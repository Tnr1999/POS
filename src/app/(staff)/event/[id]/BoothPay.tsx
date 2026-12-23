"use client";

/**
 * Booth pay screen pieces (booth only; the shop checkout keeps its own look):
 * number pad, banknote buttons, split-bill block. State and money logic stay in PaySheet (BoothPos.tsx).
 */
import { useRef, useState } from "react";
import { baht, parseBaht } from "@/lib/money";
import { remainingOf, type SplitPart } from "@/components/pos/SplitPay";

const sv = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
export const PayIconCash = () => <svg {...sv}><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6.5 9.5v.01M17.5 14.5v.01" /></svg>;
export const PayIconSplit = () => <svg {...sv}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M12 5v14" /></svg>;
export const PayIconBack = () => <svg {...sv} width={26} height={26}><path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7z" /><path d="m13 9.5 4 4M17 9.5l-4 4" /></svg>;
export const PayIconDown = ({ open }: { open?: boolean }) => <svg {...sv} width={16} height={16} className={`transition-transform duration-150 ${open ? "rotate-180" : ""}`}><path d="m6 9 6 6 6-6" /></svg>;
export const PayIconPencil = () => <svg {...sv} width={16} height={16}><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>;
export const PayIconPlus = () => <svg {...sv} width={16} height={16}><path d="M12 5v14M5 12h14" /></svg>;
export const PayIconClose = () => <svg {...sv} width={22} height={22}><path d="M6 6l12 12M18 6 6 18" /></svg>;

/** One key press on the pad, applied to a typed amount. `dot`: the "00" key becomes "." (discount, with satang). */
/** Pressing a pad / note button must not take the focus away from the amount field: typing and Enter keep working after a tap. */
export const keep = (e: React.MouseEvent) => e.preventDefault();

export function typeKey(value: string, k: string, dot: boolean): string {
  if (k === "⌫") return value.slice(0, -1);
  if (k === "00" && dot) k = ".";
  if (k === ".") return value.includes(".") ? value : value === "" ? "0." : value + ".";
  const next = (value === "0" ? "" : value) + k;
  if (/^0+$/.test(next) || next.replace(/\D/g, "").length > 7 || /\.\d{3,}$/.test(next)) return value;
  return next;
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "⌫"] as const;
export function PayKeys({ onKey, dot, className = "" }: { onKey: (k: string) => void; dot: boolean; className?: string }) {
  return (
    <div role="group" aria-label="แป้นตัวเลข" className={`grid grid-cols-3 gap-2 ${className}`}>
      {KEYS.map((k) => {
        const shown = k === "00" && dot ? "." : k;
        const dim = k === "00" || k === "⌫";
        return (
          <button
            key={k}
            type="button"
            aria-label={k === "⌫" ? "ลบ" : shown === "." ? "จุดทศนิยม" : k}
            onMouseDown={keep} onClick={() => onKey(k)}
            className={`num grid h-[var(--kh)] touch-manipulation place-items-center rounded-xl bg-slip text-[1.625rem] font-semibold leading-none shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)] transition-[transform,background-color] duration-[90ms] ease-out active:scale-[.94] active:bg-paper-deep lg:text-[1.875rem] ${dim ? "text-ink-soft" : "text-ink"}`}
          >
            {k === "⌫" ? <PayIconBack /> : shown}
          </button>
        );
      })}
    </div>
  );
}

const NOTES = [
  { v: 2000, c: "#4a6b32" }, { v: 5000, c: "#3b5f8a" }, { v: 10000, c: "#c0392b" }, { v: 50000, c: "#6c3f8f" }, { v: 100000, c: "#7d6a55" },
];
/** "พอดี" + the five notes. Tapping a note adds it; a small +฿x floats up from the button. */
export function PayNotes({ onExact, onAdd, wide, className = "" }: { onExact: () => void; onAdd: (satang: number) => void; wide: boolean; className?: string }) {
  const [floats, setFloats] = useState<{ id: number; at: number; v: number }[]>([]);
  const seq = useRef(0);
  const add = (i: number, v: number) => {
    onAdd(v);
    const id = ++seq.current;
    setFloats((f) => [...f.slice(-6), { id, at: i, v }]);
    setTimeout(() => setFloats((f) => f.filter((x) => x.id !== id)), 460);
  };
  return (
    <div role="group" aria-label="รับเป็นแบงก์ กดแล้วบวกเพิ่ม" className={`grid gap-1.5 ${wide ? "grid-cols-3 !gap-2" : "grid-cols-6"} ${className}`}>
      <button type="button" aria-label="รับพอดี" onMouseDown={keep} onClick={onExact} className="flex h-[var(--bh)] touch-manipulation items-center justify-center whitespace-nowrap rounded-xl bg-ink px-1 text-base font-bold text-paper transition-transform duration-[90ms] active:scale-[.95] lg:text-lg">พอดี</button>
      {NOTES.map((n, i) => (
        <button
          key={n.v}
          type="button"
          aria-label={`เพิ่ม ${n.v / 100} บาท`}
          onMouseDown={keep}
          onClick={() => add(i + 1, n.v)}
          style={{ background: n.c, boxShadow: `inset 0 0 0 3px ${n.c}, inset 0 0 0 4.5px rgb(255 255 255 / .3)` }}
          className="num relative flex h-[var(--bh)] touch-manipulation flex-col items-center justify-center gap-px whitespace-nowrap rounded-xl p-1 font-bold leading-[1.2] tracking-[-0.01em] text-white transition-transform duration-[90ms] active:scale-[.95]"
        >
          <span className={`${n.v === 100000 && !wide ? "text-[0.9375rem]" : "text-[1.0625rem]"} lg:text-[1.1875rem]`}>{n.v / 100}</span>
          <small className="text-[0.6875rem] font-medium leading-[1.2] opacity-90 lowh:max-lg:hidden">+ เพิ่ม</small>
          {floats.filter((f) => f.at === i + 1).map((f) => (
            <span key={f.id} aria-hidden="true" className="note-float pointer-events-none absolute -top-1 left-1/2 z-10 -translate-x-1/2 rounded-full bg-ink px-2 py-0.5 text-xs font-bold text-paper">+฿{f.v / 100}</span>
          ))}
        </button>
      ))}
    </div>
  );
}

export type SplitAdd = { parts: SplitPart[] } | null;
/** Put what was typed (or what is left) into the bill as one payment. */
export function addSplitPart(parts: SplitPart[], total: number, text: string, method: SplitPart["method"]): SplitAdd {
  const left = remainingOf(total, parts);
  const typed = text === "" ? null : parseBaht(text);
  if (left <= 0 || typed === 0 || (text !== "" && typed === null)) return null;
  const given = typed ?? left;
  const amount = Math.min(given, left);
  return { parts: [...parts, { method, amount, received: method === "CASH" ? given : amount }] };
}

const LABEL = { CASH: "เงินสด", PROMPTPAY: "พร้อมเพย์" } as const;
/** The list of what was already received in a split bill. */
export function SplitParts({ parts, onRemove }: { parts: SplitPart[]; onRemove: (i: number) => void }) {
  if (parts.length === 0) return null;
  return (
    <ul aria-label="ที่รับแล้ว" className="num rounded-[14px] bg-slip px-3 pr-1 shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)]">
      {parts.map((p, i) => (
        <li key={p.method} className={`flex min-h-[52px] items-center gap-2 text-[0.9375rem] ${i > 0 ? "border-t border-line" : ""}`}>
          <span className="w-5 text-ink-faint">{i + 1}</span>
          <span className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 font-bold ${p.method === "CASH" ? "bg-mustard-wash text-mustard" : "bg-info-wash text-info"}`}>{p.method === "CASH" ? <PayIconCash /> : null}{LABEL[p.method]}</span>
          {p.received > p.amount && <small className="whitespace-nowrap text-[0.8125rem] text-ink-faint">รับมา ฿{baht(p.received)}</small>}
          <b className="ml-auto whitespace-nowrap text-[1.0625rem]">฿{baht(p.amount)}</b>
          <button type="button" aria-label={`ลบ ${LABEL[p.method]} ฿${baht(p.amount)}`} className="grid h-11 w-11 place-items-center text-ink-faint" onClick={() => onRemove(i)}><PayIconClose /></button>
        </li>
      ))}
    </ul>
  );
}
