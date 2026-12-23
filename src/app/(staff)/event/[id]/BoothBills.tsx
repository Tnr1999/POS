"use client";

import { useState, useTransition } from "react";
import { Sheet } from "@/components/Sheet";
import { useToast } from "@/components/Toast";
import { baht } from "@/lib/money";
import { clock } from "@/lib/time";
import { VOID_REASONS } from "@/lib/voidReasons";
import { PayIconClose } from "./BoothPay";
import { boothBillsMoreAction } from "../actions";

type Bill = { id: string; label: string; total: number; method: string | null; paidAt: string; summary: string };
const LABEL: Record<string, string> = { CASH: "เงินสด", PROMPTPAY: "โอน", CARD: "บัตร", SPLIT: "แบ่งจ่าย" };
const tone = (m: string | null) => (m === "CASH" ? "bg-mustard-wash text-mustard" : m === "PROMPTPAY" ? "bg-info-wash text-info" : "bg-paper-deep text-ink-soft");
const card = "shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)]";

/** "บิลวันนี้": the day's bills as a list; picking one opens the cancel panel (beside the list on a wide screen, a bottom card on a phone). */
export function BoothBills({ boothId, bills: live, count, onClose, onVoid }: {
  boothId: string; bills: Bill[]; count: number; onClose: () => void;
  onVoid: (b: Bill, reason: string) => Promise<{ ok: boolean; error?: string; message?: string }>;
}) {
  const [sel, setSel] = useState<Bill | null>(null);
  const [older, setOlder] = useState<Bill[]>([]);
  const [found, setFound] = useState<Bill[] | null>(null);
  const [qText, setQText] = useState("");
  const [loading, startLoad] = useTransition();
  const seen = new Set(live.map((b) => b.id));
  const bills = found ?? [...live, ...older.filter((b) => !seen.has(b.id))];
  const last = bills[bills.length - 1];
  const loadMore = () => startLoad(async () => { if (!last) return; const r = await boothBillsMoreAction(boothId, last.paidAt, null); setOlder((o) => [...o, ...(r as Bill[])]); });
  const search = (v: string) => { setQText(v); const n = Number(v.replace(/\D/g, "")); if (!v.trim() || !n) { setFound(null); return; } startLoad(async () => { setFound((await boothBillsMoreAction(boothId, null, n)) as Bill[]); }); };
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();
  const why = reason === "อื่นๆ" ? other.trim() : reason;
  const pick = (b: Bill) => { setSel(b); setReason(""); setOther(""); setError(null); };

  const panel = sel && (
    <section aria-label={`ยกเลิกบิล ${sel.label}`} className={`rounded-[18px] bg-slip p-5 ${card}`}>
      <h2 className="text-xl font-bold leading-[1.4]">ยกเลิกบิล {sel.label}</h2>
      <div className="mt-3 flex items-baseline justify-between gap-3 border-b border-line pb-3">
        <span className="min-w-0 text-[0.9375rem] leading-[1.5] [overflow-wrap:anywhere]">{sel.summary}<span className="num block text-[0.8125rem] text-ink-faint">{clock(sel.paidAt)}{sel.method ? ` · ${LABEL[sel.method] ?? sel.method}` : ""}</span></span>
        <b className="num shrink-0 whitespace-nowrap">฿{baht(sel.total)}</b>
      </div>
      <p className="mt-3 text-sm font-semibold">เหตุผล</p>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="เหตุผลที่ยกเลิก">
        {[...VOID_REASONS, "อื่นๆ"].map((r) => (
          <button key={r} type="button" aria-pressed={reason === r} onClick={() => { setReason(r); setError(null); }} className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-[0.9375rem] transition-colors duration-150 ${reason === r ? "bg-ink font-bold text-paper" : `bg-slip ${card}`}`}>{r}</button>
        ))}
      </div>
      {reason === "อื่นๆ" && (
        <div className="mt-3"><label className="sr-only" htmlFor="void-other">เหตุผลอื่นๆ</label><input id="void-other" className="field" maxLength={100} placeholder="พิมพ์เหตุผลสั้นๆ" value={other} onChange={(e) => setOther(e.target.value)} /></div>
      )}
      <p className="mt-3 rounded-xl bg-chili-wash px-3 py-2.5 text-sm leading-[1.6] text-chili-deep">คืนเงิน <b className="num">฿{baht(sel.total)}</b> ให้ลูกค้า บิลนี้จะไม่ถูกนับในยอดขาย และสต็อกที่ตัดไปจะกลับคืน</p>
      {error && <p role="alert" className="mt-2 font-bold text-chili-deep">{error}</p>}
      <div className="mt-3 flex gap-3">
        <button type="button" className="btn btn-lg flex-1" disabled={pending} onClick={() => setSel(null)}>ไม่ทำ</button>
        <button type="button" className="btn btn-danger-solid btn-lg flex-1" disabled={pending || !why} onClick={() => start(async () => {
          const r = await onVoid(sel, why);
          if (!r.ok) { setError(r.error ?? "ทำรายการไม่สำเร็จ"); return; }
          toast(r.message ?? "เรียบร้อย");
          setSel(null);
        })}>{pending ? "กำลังทำ…" : "ยกเลิกบิล"}</button>
      </div>
    </section>
  );

  return (
    <Sheet open page bare onClose={onClose} title="บิลวันนี้">
      <div className="flex h-full min-h-0 flex-col overflow-y-auto">
        <header className="flex min-h-[4.5rem] items-center gap-3 border-b border-line bg-slip px-4 lg:px-7">
          <h1 className="min-w-0 truncate text-[1.625rem] font-bold leading-[1.4]">บิลวันนี้</h1>
          <span className="num ml-auto whitespace-nowrap text-sm text-ink-soft">{count} บิล</span>
          <button type="button" aria-label="ปิด" onClick={onClose} className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slip ${card}`}><PayIconClose /></button>
        </header>
        <div className="grid items-start gap-4 px-4 py-5 lg:grid-cols-[minmax(0,1fr)_25rem] lg:px-7">
          <div className="min-w-0">
            <label className="sr-only" htmlFor="bill-q">ค้นเลขคิว</label>
            <input id="bill-q" className="field mb-3 w-full" inputMode="numeric" placeholder="ค้นเลขคิว เช่น 25" value={qText} onChange={(e) => search(e.target.value)} />
          {bills.length === 0 ? (
              <p className="py-16 text-center text-ink-faint">{found ? "ไม่พบเลขคิวนี้วันนี้" : "ยังไม่มีบิลวันนี้"}</p>
            ) : (
              <ul className={`rounded-[18px] bg-slip px-1.5 py-1 ${card}`}>
                {bills.map((b, i) => (
                  <li key={b.id} className={i > 0 ? "border-t border-line" : ""}>
                    <button type="button" aria-pressed={sel?.id === b.id} onClick={() => pick(b)} className={`flex min-h-14 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-150 ${sel?.id === b.id ? "bg-paper-deep" : ""}`}>
                      <span className="num w-16 shrink-0 whitespace-nowrap text-[1.1875rem] font-bold">{b.label}</span>
                      {b.method && <span className={`inline-flex min-h-6 shrink-0 items-center whitespace-nowrap rounded-lg px-2 text-xs font-semibold ${tone(b.method)}`}>{LABEL[b.method] ?? b.method}</span>}
                      <span className="hidden min-w-0 flex-1 truncate text-sm text-ink-soft md:block" title={b.summary}>{b.summary}</span>
                      <span className="num ml-auto whitespace-nowrap text-sm text-ink-faint">{clock(b.paidAt)}</span>
                      <b className="num w-24 shrink-0 whitespace-nowrap text-right text-[1.0625rem]">฿{baht(b.total)}</b>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!found && count > bills.length && (
              <button type="button" className="btn mt-3 w-full" disabled={loading} onClick={loadMore}>{loading ? "กำลังโหลด…" : `ดูบิลก่อนหน้า (เหลือ ${count - bills.length})`}</button>
            )}
          </div>
          {panel && <div className="max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:max-h-[88dvh] max-lg:overflow-y-auto max-lg:rounded-t-[28px] max-lg:bg-paper max-lg:p-3 max-lg:shadow-[0_-8px_28px_rgb(43_33_26/.22)]">{panel}</div>}
        </div>
      </div>
    </Sheet>
  );
}
