"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useToast } from "@/components/Toast";
import { baht, parseBaht } from "@/lib/money";
import { dateTime } from "@/lib/time";

export type CloseRow = { id: string; day: string; float: number; cashSales: number; expected: number; counted: number; diff: number; note: string | null; staffName: string | null; createdAt: string };

export function DiffText({ diff, className = "" }: { diff: number; className?: string }) {
  if (diff === 0) return <span className={`font-semibold text-ok ${className}`}>ตรงพอดี</span>;
  return diff > 0
    ? <span className={`font-semibold text-mustard ${className}`}>เกิน ฿{baht(diff)}</span>
    : <span className={`font-semibold text-chili-deep ${className}`}>ขาด ฿{baht(-diff)}</span>;
}

export type CloseSave = (v: { float: number; counted: number; note?: string }) => Promise<{ ok: true; diff: number; expected: number } | { ok: false; error: string }>;

/**
 * Closing count of one cash drawer (a booth's or the restaurant's: the caller supplies `save` and the wording). Unlike a calculator it saves the result, so the owner can see
 * later who was short and by how much. `cashSales` is today's cash from the database.
 * The button sits at the top of the page; the count itself is a receipt-style sheet with the on-screen keypad.
 */
export function CashClosePanel({ save: saveFn, cashSales, closes, today, what = "บูธ", hint = "บันทึกไว้ในรายงานบูธ เจ้าของเห็น ไม่ต้องตามหาตอนนี้" }: { save: CloseSave; cashSales: number; closes: CloseRow[]; today: string; /** "บูธ" | "ร้าน" */ what?: string; hint?: string }) {
  const [floatText, setFloat] = useState("");
  const [countedText, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const toast = useToast();

  // Thai digits and a trailing "บาท" are fine; anything else says which field is wrong instead of quietly counting as 0
  const norm = (v: string) => v.replace(/[๐-๙]/g, (c) => String(c.charCodeAt(0) - 0x0e50)).replace(/บาท/g, "");
  const float = floatText.trim() === "" ? 0 : parseBaht(norm(floatText));
  const counted = countedText.trim() === "" ? null : parseBaht(norm(countedText));
  const floatBad = floatText.trim() !== "" && float === null;
  const countedBad = countedText.trim() !== "" && counted === null;
  const expected = (float ?? 0) + cashSales;
  const diff = counted === null || float === null ? null : counted - expected;
  const todays = closes.filter((c) => c.day === today);

  function save() {
    if (float === null || counted === null) { setError(floatBad ? "เงินทอนตั้งต้นไม่ใช่ตัวเลข" : "ใส่เงินที่นับได้เป็นตัวเลข"); return; }
    setError(null);
    start(async () => {
      const r = await saveFn({ float, counted, note: note.trim() || undefined });
      if (!r.ok) { setError(r.error); return; }
      toast(r.diff === 0 ? `บันทึกปิด${what}แล้ว เงินตรงพอดี` : `บันทึกปิด${what}แล้ว ${r.diff > 0 ? "เงินเกิน" : "เงินขาด"} ฿${baht(Math.abs(r.diff))}`);
      setCounted(""); setNote("");
      router.refresh();
    });
  }

  return (
    <section className="card p-4 md:p-5" aria-labelledby="close-h">
      <div className="flex items-center justify-between gap-3">
        <h2 id="close-h" className="text-lg font-bold leading-normal">ปิดยอด{what}</h2>
        <span className={`shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ${todays.length ? "bg-herb-wash text-ok" : "bg-paper-deep text-ink-soft"}`}>{todays.length ? "บันทึกแล้ว" : closes.length ? "วันนี้ยังไม่บันทึก" : "ยังไม่เคยบันทึก"}</span>
      </div>
      <dl className="num mt-3 divide-y divide-line border-b border-line">
        <div className="flex items-center justify-between gap-3 py-3">
          <dt className="min-w-0"><span className="block font-bold">ควรมีเงินในลิ้นชัก</span><span className="block text-[0.8125rem] leading-[1.5] text-ink-soft">ขายเงินสด ฿{baht(cashSales)} + <span className="whitespace-nowrap">เงินทอนตั้งต้น</span> ฿{baht(float ?? 0)}</span></dt>
          <dd className="display shrink-0 whitespace-nowrap text-xl font-bold">฿{baht(expected)}</dd>
        </div>
      </dl>
      <div className="md:grid md:grid-cols-2 md:items-end md:gap-x-4 lg:block"><div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 md:order-2 md:flex-col md:items-stretch md:justify-end lg:flex-row lg:items-center lg:justify-between">
        <label htmlFor="close-float" className="text-sm font-semibold text-ink-soft">เงินทอนตั้งต้นในลิ้นชัก</label>
        <input id="close-float" className="field num !min-h-11 !w-32 text-right md:!w-full lg:!w-32" inputMode="decimal" placeholder="0" value={floatText} onChange={(e) => setFloat(e.target.value)} aria-invalid={floatBad || undefined} aria-describedby={floatBad ? "close-float-err" : undefined} />
        {floatBad && <p id="close-float-err" role="alert" className="basis-full text-right text-sm font-semibold text-chili-deep">เงินทอนตั้งต้นไม่ใช่ตัวเลข พิมพ์เฉพาะตัวเลข เช่น 500</p>}
      </div>
      <div className="md:order-1">      <label htmlFor="close-counted" className="mt-3 block text-sm font-semibold">นับเงินสดจริง</label>
      <input id="close-counted" className="field num mt-1 !min-h-[3.25rem] w-full focus:!border-info text-xl font-bold" inputMode="decimal" placeholder="฿0" value={countedText} onChange={(e) => setCounted(e.target.value)} aria-invalid={countedBad || undefined} aria-describedby={countedBad ? "close-counted-err" : undefined} />
      {countedBad && <p id="close-counted-err" role="alert" className="mt-2 text-sm font-semibold text-chili-deep">เงินที่นับได้ไม่ใช่ตัวเลข พิมพ์เฉพาะตัวเลข เช่น 1250 หรือ 1250.50</p>}
      </div></div>
      {diff !== null && (
        <p role="status" aria-live="polite" className={`mt-3 flex items-start gap-3 rounded-2xl px-4 py-3 text-[0.9375rem] leading-[1.6] ${diff === 0 ? "bg-herb-wash text-ok" : diff > 0 ? "bg-sun-wash text-ink" : "bg-chili-wash text-chili-deep"}`}>
          <span><b>{diff === 0 ? "ตรงพอดี" : diff > 0 ? `เงินเกิน ฿${baht(diff)}` : `เงินขาด ฿${baht(-diff)}`}</b>{diff !== 0 && <> {hint}</>}</span>
        </p>
      )}
      <label htmlFor="close-note" className="mt-3 block text-sm font-semibold">หมายเหตุ (ไม่บังคับ)</label>
      <input id="close-note" className="field mt-1" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ทอนผิด 1 บิล" />
      {error && <p role="alert" className="mt-2 font-bold text-chili-deep">{error}</p>}
      <button type="button" className="btn btn-brand btn-lg mt-3 w-full" onClick={save} disabled={pending || counted === null}>{pending ? "กำลังบันทึก…" : "บันทึกปิดยอด"}</button>
      <p className="mt-2 text-xs text-ink-faint">บันทึกแล้วแก้ไขไม่ได้ — ถ้านับผิดให้บันทึกใหม่ ระบบใช้ครั้งล่าสุด</p>
      <h3 className="label mt-4">ที่บันทึกไว้</h3>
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
    </section>
  );
}
