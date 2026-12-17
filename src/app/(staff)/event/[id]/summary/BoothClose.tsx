"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useToast } from "@/components/Toast";
import { baht, parseBaht } from "@/lib/money";
import { dateTime } from "@/lib/time";
import { saveCloseAction } from "../../actions";

export type CloseRow = { id: string; day: string; float: number; cashSales: number; expected: number; counted: number; diff: number; note: string | null; staffName: string | null; createdAt: string };

export function DiffText({ diff, className = "" }: { diff: number; className?: string }) {
  if (diff === 0) return <span className={`font-semibold text-ok ${className}`}>ตรงพอดี</span>;
  return diff > 0
    ? <span className={`font-semibold text-mustard ${className}`}>เกิน ฿{baht(diff)}</span>
    : <span className={`font-semibold text-chili-deep ${className}`}>ขาด ฿{baht(-diff)}</span>;
}

/**
 * Closing count of one booth's drawer. Unlike a calculator it saves the result, so the owner can see
 * later who was short and by how much. `cashSales` is today's cash from the database.
 */
export function BoothClosePanel({ boothId, cashSales, closes, today }: { boothId: string; cashSales: number; closes: CloseRow[]; today: string }) {
  const [floatText, setFloat] = useState("");
  const [countedText, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const toast = useToast();

  const float = floatText === "" ? 0 : parseBaht(floatText);
  const counted = countedText === "" ? null : parseBaht(countedText);
  const expected = (float ?? 0) + cashSales;
  const diff = counted === null ? null : counted - expected;
  const todays = closes.filter((c) => c.day === today);

  function save() {
    if (float === null || counted === null) { setError("ใส่จำนวนเงินเป็นตัวเลข"); return; }
    setError(null);
    start(async () => {
      const r = await saveCloseAction({ boothId, float, counted, note: note.trim() || undefined });
      if (!r.ok) { setError(r.error); return; }
      toast(r.diff === 0 ? "บันทึกปิดบูธแล้ว เงินตรงพอดี" : `บันทึกปิดบูธแล้ว ${r.diff > 0 ? "เงินเกิน" : "เงินขาด"} ฿${baht(Math.abs(r.diff))}`);
      setCounted(""); setNote("");
      router.refresh();
    });
  }

  return (
    <section className="card mt-4 p-4 md:p-5" aria-labelledby="close-h">
      <h2 id="close-h" className="text-lg font-semibold">ปิดบูธ · นับเงินสด</h2>
      <p className="mt-1 text-sm text-ink-soft">นับเงินในลิ้นชักแล้วกดบันทึก ระบบเก็บผลไว้ให้เจ้าของดูย้อนหลัง (ยอดขายเงินสดไม่รวมเงินโอน)</p>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <div>
            <label className="label" htmlFor="close-float">เงินทอนตั้งต้นในลิ้นชัก (บาท)</label>
            <input id="close-float" className="field num" inputMode="decimal" placeholder="0" value={floatText} onChange={(e) => setFloat(e.target.value)} aria-invalid={float === null} />
          </div>
          <dl className="num flex justify-between text-ink-soft"><dt>ยอดเงินสดที่ขายได้วันนี้</dt><dd>฿{baht(cashSales)}</dd></dl>
          <dl className="num flex justify-between font-bold"><dt>ควรมีเงินในลิ้นชัก</dt><dd>฿{baht(expected)}</dd></dl>
          <div>
            <label className="label" htmlFor="close-counted">นับได้จริง (บาท)</label>
            <input id="close-counted" className="field num !min-h-12 text-xl" inputMode="decimal" value={countedText} onChange={(e) => setCounted(e.target.value)} aria-invalid={counted === null && countedText !== ""} />
          </div>
          <p className="text-lg" aria-live="polite">{diff === null ? null : <DiffText diff={diff} />}</p>
          <div>
            <label className="label" htmlFor="close-note">หมายเหตุ (ไม่บังคับ)</label>
            <input id="close-note" className="field" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ทอนผิด 1 บิล" />
          </div>
          {error && <p role="alert" className="font-semibold text-chili-deep">{error}</p>}
          <button className="btn btn-brand btn-lg w-full" onClick={save} disabled={pending || counted === null}>{pending ? "กำลังบันทึก…" : "บันทึกปิดบูธ"}</button>
        </div>

        <div>
          <h3 className="label">ที่บันทึกไว้</h3>
          {closes.length === 0 ? (
            <p className="text-sm text-ink-faint">ยังไม่เคยบันทึก</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {closes.slice(0, 8).map((c) => (
                <li key={c.id} className="py-2">
                  <div className="num flex items-baseline justify-between gap-2">
                    <span>{c.day === today ? "วันนี้" : c.day} <span className="text-ink-faint">{dateTime(c.createdAt)}{c.staffName ? ` · ${c.staffName}` : ""}</span></span>
                    <DiffText diff={c.diff} />
                  </div>
                  <p className="num text-ink-faint">ควรมี ฿{baht(c.expected)} · นับได้ ฿{baht(c.counted)}</p>
                  {c.note && <p className="text-ink-soft">{c.note}</p>}
                </li>
              ))}
            </ul>
          )}
          {todays.length > 1 && <p className="mt-2 text-xs text-ink-faint">วันนี้นับไว้ {todays.length} ครั้ง ครั้งล่าสุดเป็นตัวที่ใช้</p>}
        </div>
      </div>
    </section>
  );
}
