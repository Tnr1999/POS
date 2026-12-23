"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Keypad } from "@/components/Keypad";
import { Sheet } from "@/components/Sheet";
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
  const [open, setOpen] = useState(false);
  const [floatText, setFloat] = useState("");
  const [countedText, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [focused, setFocused] = useState<"counted" | "float">("counted");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const toast = useToast();

  const float = floatText === "" ? 0 : parseBaht(floatText);
  const counted = countedText === "" ? null : parseBaht(countedText);
  const expected = (float ?? 0) + cashSales;
  const diff = counted === null ? null : counted - expected;
  const todays = closes.filter((c) => c.day === today);
  const ring = (f: "counted" | "float") => (focused === f ? " !border-brand ring-2 ring-brand/40" : "");

  function save() {
    if (float === null || counted === null) { setError("ใส่จำนวนเงินเป็นตัวเลข"); return; }
    setError(null);
    start(async () => {
      const r = await saveFn({ float, counted, note: note.trim() || undefined });
      if (!r.ok) { setError(r.error); return; }
      toast(r.diff === 0 ? `บันทึกปิด${what}แล้ว เงินตรงพอดี` : `บันทึกปิด${what}แล้ว ${r.diff > 0 ? "เงินเกิน" : "เงินขาด"} ฿${baht(Math.abs(r.diff))}`);
      setCounted(""); setNote(""); setNoteOpen(false); setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <section className="card p-4 md:p-5" aria-labelledby="close-h">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2"><h2 id="close-h" className="text-lg font-semibold leading-normal">ปิดยอด{what}</h2><span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${todays.length ? "bg-herb-wash text-ok" : "bg-paper-deep text-ink-soft"}`}>{todays.length ? "บันทึกแล้ว" : "วันนี้ยังไม่บันทึก"}</span></div>
            <p className="mt-0.5 text-sm leading-normal text-ink-soft">นับเงินสดในลิ้นชักแล้วบันทึก เจ้าของดูย้อนหลังได้</p>
          </div>
          <button type="button" className="btn btn-brand btn-lg w-full" onClick={() => setOpen(true)}>ปิดยอด{what}</button>
        </div>
        <h3 className="label mt-4">ที่บันทึกไว้</h3>
        {closes.length === 0 ? (
          <p className="text-sm text-ink-faint">วันนี้ยังไม่บันทึก</p>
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

      <Sheet
        open={open} onClose={() => !pending && setOpen(false)} title={`ปิดยอด${what}`} wide
        footer={
          <div className="space-y-2 md:mx-auto md:max-w-[35rem]">
            {error && <p role="alert" className="font-semibold text-chili-deep">{error}</p>}
            <p className="text-xs text-ink-soft">บันทึกแล้วแก้ไขไม่ได้ — ถ้านับผิดให้บันทึกใหม่ ระบบใช้ครั้งล่าสุด</p>
            <div className="flex gap-3">
              <button type="button" className="btn btn-lg" onClick={() => setOpen(false)} disabled={pending}>ยกเลิก</button>
              <button type="button" className="btn btn-brand btn-lg min-w-0 flex-1" onClick={save} disabled={pending || counted === null}>{pending ? "กำลังบันทึก…" : counted === null ? "ยืนยันปิดยอด" : `ปิด${what} ฿${baht(counted)}`}</button>
            </div>
          </div>
        }
      >
        <div className="mx-auto max-w-[35rem] md:grid md:max-w-none md:grid-cols-[1fr_20rem] md:items-start md:gap-6">
          <div>
          <dl className="num divide-y divide-line border-y border-line">
            <div className="flex items-center justify-between gap-3 py-2 short:py-0.5"><dt className="text-ink-soft">ยอดเงินสดที่ขายได้วันนี้</dt><dd className="display font-semibold">฿{baht(cashSales)}</dd></div>
            <div className="flex items-center justify-between gap-3 py-2 short:py-0.5">
              <dt><label htmlFor="close-float" className="text-ink-soft">เงินทอนตั้งต้นในลิ้นชัก</label></dt>
              <dd><input id="close-float" className={`field num !min-h-11 short:!min-h-10 !w-32 text-right${ring("float")}`} inputMode="none" placeholder="0" value={floatText} onFocus={() => setFocused("float")} onChange={(e) => setFloat(e.target.value)} aria-invalid={float === null} /></dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2 short:py-0.5"><dt className="font-semibold">ควรมีเงินในลิ้นชัก</dt><dd className="display text-xl font-bold">฿{baht(expected)}</dd></div>
            <div className="flex items-center justify-between gap-3 py-2 short:py-0.5">
              <dt><label htmlFor="close-counted" className="font-semibold">นับเงินสดจริง</label></dt>
              <dd><input id="close-counted" className={`field num !min-h-12 short:!min-h-10 !w-36 text-right text-xl font-bold${ring("counted")}`} inputMode="none" placeholder="0" value={countedText} onFocus={() => setFocused("counted")} onChange={(e) => setCounted(e.target.value)} aria-invalid={counted === null && countedText !== ""} /></dd>
            </div>
          </dl>
          <div className={`mt-3 min-h-12 rounded-2xl p-3 text-lg short:mt-1 short:min-h-0 short:p-2 ${diff === null ? "bg-paper-deep" : diff === 0 ? "bg-herb-wash" : "bg-sun-wash"}`} aria-live="polite">
            {diff === null ? <span className="text-sm text-ink-faint">ใส่ยอดที่นับได้เพื่อดูผลต่าง</span> : (
              <><DiffText diff={diff} />{diff !== 0 && <span className="block text-sm font-normal text-ink-soft">{hint}</span>}</>
            )}
          </div>
          {noteOpen ? (
            <div className="mb-2">
              <label className="label" htmlFor="close-note">หมายเหตุ (ไม่บังคับ)</label>
              <input id="close-note" className="field" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ทอนผิด 1 บิล" />
            </div>
          ) : (
            <button type="button" className="btn btn-quiet btn-sm mb-2 -ml-3 short:mb-0" onClick={() => setNoteOpen(true)}>+ หมายเหตุ</button>
          )}
          </div>
          <Keypad value={focused === "float" ? floatText : countedText} onChange={focused === "float" ? setFloat : setCounted} allowDot />
        </div>
      </Sheet>
    </>
  );
}
