"use client";

import { useState } from "react";
import { baht, parseBaht } from "@/lib/money";

/** Drawer check: starting float + cash sales should equal what is counted. Nothing is stored - it is a calculator. */
export function CashCount({ cashSales }: { cashSales: number }) {
  const [floatText, setFloat] = useState("");
  const [countedText, setCounted] = useState("");
  const start = floatText === "" ? 0 : parseBaht(floatText);
  const counted = countedText === "" ? null : parseBaht(countedText);
  const expected = (start ?? 0) + cashSales;
  const diff = counted === null ? null : counted - expected;

  return (
    <div className="mt-3 max-w-sm space-y-3">
      <div>
        <label className="label" htmlFor="float">เงินทอนตั้งต้นในลิ้นชัก (บาท)</label>
        <input id="float" className="field num" inputMode="decimal" placeholder="0" value={floatText} onChange={(e) => setFloat(e.target.value)} aria-invalid={start === null} />
      </div>
      <dl className="num flex justify-between text-ink-soft"><dt>ยอดเงินสดที่ขายได้</dt><dd>฿{baht(cashSales)}</dd></dl>
      <dl className="num flex justify-between font-bold"><dt>ควรมีเงินในลิ้นชัก</dt><dd>฿{baht(expected)}</dd></dl>
      <div>
        <label className="label" htmlFor="counted">นับได้จริง (บาท)</label>
        <input id="counted" className="field num !min-h-12 text-xl" inputMode="decimal" value={countedText} onChange={(e) => setCounted(e.target.value)} aria-invalid={counted === null && countedText !== ""} />
      </div>
      <p className="text-lg" aria-live="polite">
        {diff === null ? null : diff === 0 ? (
          <span className="font-bold text-herb">ตรงพอดี</span>
        ) : diff > 0 ? (
          <span className="font-bold text-mustard">เงินเกิน ฿{baht(diff)}</span>
        ) : (
          <span className="font-bold text-chili-deep">เงินขาด ฿{baht(-diff)}</span>
        )}
      </p>
    </div>
  );
}
