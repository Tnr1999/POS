"use client";

import { useState } from "react";
import { Keypad } from "@/components/Keypad";
import { baht, parseBaht } from "@/lib/money";

export type SplitPart = { method: "CASH" | "PROMPTPAY"; amount: number; received: number };
const LABEL = { CASH: "เงินสด", PROMPTPAY: "พร้อมเพย์" } as const;
const WAYS = [2, 3, 4, 5];

/** What is still owed after the parts so far (negative = the bill got smaller after parts were added). */
export const remainingOf = (total: number, parts: SplitPart[]) => total - parts.reduce((s, p) => s + p.amount, 0);

/**
 * Pay one bill with more than one method, or in several goes (friends splitting).
 * One amount field + the keypad: type what this person hands over, then press the method they used.
 * Cash may be more than what is left (the change is shown); a transfer never is. The parent owns `parts`
 * and sends them to the server, which checks again that they add up to the bill.
 */
export function SplitPay({ total, parts, onChange }: { total: number; parts: SplitPart[]; onChange: (p: SplitPart[]) => void }) {
  const [text, setText] = useState("");
  const left = remainingOf(total, parts);
  const typed = text === "" ? null : parseBaht(text);
  const used = new Set(parts.map((p) => p.method));
  const change = parts.reduce((s, p) => s + (p.received - p.amount), 0);

  function add(method: SplitPart["method"]) {
    if (left <= 0 || typed === 0 || (text !== "" && typed === null)) return;
    const given = typed ?? left;
    const amount = Math.min(given, left);
    onChange([...parts, { method, amount, received: method === "CASH" ? given : amount }]);
    setText("");
  }

  return (
    <div className="flex flex-col gap-2.5">
      {parts.length > 0 && (
        <ul className="num divide-y divide-line rounded-2xl bg-paper px-3.5" aria-label="ที่รับแล้ว">
          {parts.map((p, i) => (
            <li key={p.method} className="flex items-center gap-2 py-2 text-sm">
              <span className="min-w-0 flex-1">{LABEL[p.method]}{p.received > p.amount && <span className="text-ink-faint"> · รับมา ฿{baht(p.received)}</span>}</span>
              <b className="text-base">฿{baht(p.amount)}</b>
              <button type="button" className="grid h-11 w-9 place-items-center text-ink-faint" aria-label={`ลบ ${LABEL[p.method]} ฿${baht(p.amount)}`} onClick={() => onChange(parts.filter((_, j) => j !== i))}>✕</button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-baseline justify-between px-1" aria-live="polite">
        <span className="text-sm text-ink-soft">{left < 0 ? "ยอดบิลเปลี่ยน — ลบรายการที่รับแล้วแล้วเพิ่มใหม่" : left === 0 ? "รับครบแล้ว" : "เหลืออีก"}</span>
        {left >= 0 && <b className={`num text-[1.625rem] font-semibold ${left === 0 ? "text-herb" : ""}`}>฿{baht(left)}</b>}
      </div>
      {change > 0 && <p className="num px-1 text-right text-sm text-ink-soft">เงินทอนรวม <b className="text-herb">฿{baht(change)}</b></p>}

      {left > 0 && (
        <>
          <div role="group" aria-label="หารเท่ากัน" className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-sm text-ink-soft">หารเท่า (คน)</span>
            {WAYS.map((n) => (
              <button key={n} type="button" className="chip !min-h-9 num !px-4" aria-label={`หาร ${n} คน`} onClick={() => setText(String(Math.ceil(total / n) / 100))}>{n}</button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-paper px-3.5 py-1.5">
            <label htmlFor="split-amount" className="text-sm text-ink-soft">รับมา</label>
            <input id="split-amount" className="field num !min-h-11 !flex-1 !border-0 !bg-transparent text-right text-[1.625rem] font-semibold placeholder:text-base placeholder:font-normal placeholder:text-ink-faint" inputMode="none" placeholder={`ไม่กรอก = ฿${baht(left)}`} value={text} onChange={(e) => setText(e.target.value)} aria-invalid={text !== "" && typed === null} />
            <button type="button" className="min-h-11 px-1.5 text-[0.8125rem] font-semibold text-accent-deep" onClick={() => setText("")}>ล้าง</button>
          </div>
          <div className="[&_button]:!min-h-11 [&_button]:!rounded-xl [&_button]:!border-0 [&_button]:!bg-paper [&_.grid]:!gap-2 [&_.grid]:!mt-0"><Keypad value={text} onChange={setText} /></div>
          <div className="grid grid-cols-2 gap-2">
            {(["CASH", "PROMPTPAY"] as const).map((m) => (
              <button key={m} type="button" className="btn btn-lg" disabled={used.has(m) || typed === 0 || (text !== "" && typed === null)} onClick={() => add(m)}>
                + {LABEL[m]}{used.has(m) ? " (ใช้แล้ว)" : ""}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
