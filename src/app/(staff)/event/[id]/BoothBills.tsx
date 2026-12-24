"use client";

import { useState, useTransition } from "react";
import { useToast } from "@/components/Toast";
import { baht } from "@/lib/money";
import { clock } from "@/lib/time";
import { VOID_REASONS } from "@/lib/voidReasons";
import type { OfflineSale } from "@/lib/boothOffline";
import { boothBillsMoreAction } from "../actions";

type Bill = { id: string; label: string; total: number; method: string | null; paidAt: string; summary: string };
const LABEL: Record<string, string> = { CASH: "เงินสด", PROMPTPAY: "โอน", CARD: "บัตร", SPLIT: "แบ่งจ่าย" };
const tone = (m: string | null) => (m === "CASH" ? "bg-mustard-wash text-mustard" : m === "PROMPTPAY" ? "bg-info-wash text-info" : "bg-paper-deep text-ink-soft");
const card = "shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)]";

/** "บิลวันนี้": the day's bills as a list; picking one opens the cancel panel (beside the list on a wide screen, a bottom card on a phone). */
export function BoothBills({ boothId, bills: live, voided: cancelled = [], count, onClose, onVoid, queue = [], onRetry }: {
  boothId: string; bills: Bill[]; /** today's cancelled bills (shown struck through) */ voided?: Bill[]; count: number; onClose: () => void; /** sales kept on this device, not sent yet */ queue?: OfflineSale[]; onRetry?: () => void;
  onVoid: (b: Bill, reason: string) => Promise<{ ok: boolean; error?: string; message?: string }>;
}) {
  const [sel, setSel] = useState<Bill | null>(null);
  const [older, setOlder] = useState<Bill[]>([]);
  const [found, setFound] = useState<Bill[] | null>(null);
  const [qText, setQText] = useState("");
  const [loading, startLoad] = useTransition();
  const [voided, setVoided] = useState<Set<string>>(new Set()); // cancelled here: never shown (or cancelled again) from a stale search result
  const [netErr, setNetErr] = useState<string | null>(null);
  const seen = new Set(live.map((b) => b.id));
  const bills = (found ?? [...live, ...older.filter((b) => !seen.has(b.id))]).filter((b) => !voided.has(b.id));
  const last = bills[bills.length - 1];
  const gone = new Set(cancelled.map((b) => b.id));
  const rows = [...bills.filter((b) => !gone.has(b.id)).map((b) => ({ b, void: false })), ...(found ? [] : cancelled.map((b) => ({ b, void: true })))].sort((x, y) => (x.b.paidAt < y.b.paidAt ? 1 : -1));
  const NET = "ต่อเน็ตไม่ได้ในตอนนี้ ดูได้เฉพาะบิลที่โหลดไว้แล้ว";
  const loadMore = () => startLoad(async () => { if (!last) return; setNetErr(null); try { const r = await boothBillsMoreAction(boothId, last.paidAt, null); setOlder((o) => [...o, ...(r as Bill[])]); } catch { setNetErr(NET); } });
  const search = (v: string) => { setQText(v); const n = Number(v.replace(/\D/g, "")); if (!v.trim() || !n) { setFound(null); return; } startLoad(async () => { setNetErr(null); try { setFound((await boothBillsMoreAction(boothId, null, n)) as Bill[]); } catch { setNetErr(NET); } }); };
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();
  const why = reason === "อื่นๆ" ? other.trim() : reason;
  const pick = (b: Bill) => { setSel(b); setReason(""); setOther(""); setError(null); };

  const waiting = queue.reduce((s, q) => s + q.total, 0);
  const empty = (
    <section aria-label="เลือกบิล" className={`rounded-[18px] bg-slip p-5 text-ink-soft ${card}`}>
      <h2 className="text-xl font-bold leading-[1.4] text-ink">เลือกบิลทางซ้าย</h2>
      <p className="mt-2 text-[0.9375rem] leading-[1.6]">แตะบิลเพื่อพิมพ์ใบเสร็จซ้ำ หรือยกเลิกบิลที่คิดผิด</p>
    </section>
  );
  const panel = sel && (
    <section aria-label={`ยกเลิกบิล ${sel.label}`} className={`rounded-[18px] bg-slip p-5 max-lg:flex max-lg:max-h-full max-lg:min-h-0 max-lg:flex-col ${card}`}>
      <div className="flex items-center gap-3"><h2 className="mr-auto min-w-0 truncate text-xl font-bold leading-[1.4]">ยกเลิกบิล {sel.label}</h2><a className="btn btn-sm shrink-0" href={`/receipt/${sel.id}?print=1`} target="_blank" rel="noopener">พิมพ์ซ้ำ</a></div>
      <div className="min-h-0 max-lg:flex-1 max-lg:overflow-y-auto max-lg:overscroll-contain">
      <div className="mt-3 flex items-baseline justify-between gap-3 border-b border-line pb-3">
        <span className="min-w-0 text-[0.9375rem] leading-[1.5] [overflow-wrap:anywhere]">{sel.summary}<span className="num block text-[0.8125rem] text-ink-faint">{clock(sel.paidAt)}{sel.method ? ` · ${LABEL[sel.method] ?? sel.method}` : ""}</span></span>
        <b className="num shrink-0 whitespace-nowrap">฿{baht(sel.total)}</b>
      </div>
      <p className="mt-3 text-sm font-semibold">เหตุผล</p>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="เหตุผลที่ยกเลิก">
        {[...VOID_REASONS, "อื่นๆ"].map((r) => (
          <button key={r} type="button" aria-pressed={reason === r} onClick={() => { setReason(r); setError(null); }} className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-[0.9375rem] transition-colors duration-150 ${reason === r ? "bg-ink font-bold text-paper" : `bg-slip shadow-[inset_0_0_0_1.5px_var(--color-edge)]`}`}>{r}</button>
        ))}
      </div>
      {reason === "อื่นๆ" && (
        <div className="mt-3"><label className="sr-only" htmlFor="void-other">เหตุผลอื่นๆ</label><input id="void-other" className="field" maxLength={100} placeholder="พิมพ์เหตุผลสั้นๆ" value={other} onChange={(e) => setOther(e.target.value)} /></div>
      )}
      <p className="mt-3 rounded-xl bg-chili-wash px-3 py-2.5 text-sm leading-[1.6] text-chili-deep">คืนเงิน <b className="num">฿{baht(sel.total)}</b> ให้ลูกค้า บิลนี้จะไม่ถูกนับในยอดขาย และสต็อกที่ตัดไปจะกลับคืน</p>
      {error && <p role="alert" className="mt-2 font-bold text-chili-deep">{error}</p>}
      </div>
      <div className="mt-3 flex shrink-0 gap-3">
        <button type="button" className="btn btn-lg flex-1" disabled={pending} onClick={() => setSel(null)}>ไม่ทำ</button>
        <button type="button" className="btn btn-danger-solid btn-lg flex-1" disabled={pending || !why} onClick={() => start(async () => {
          const r = await onVoid(sel, why);
          if (!r.ok) { setError(r.error ?? "ทำรายการไม่สำเร็จ"); return; }
          toast(r.message ?? "เรียบร้อย");
          setVoided((v) => new Set(v).add(sel.id));
          setSel(null);
        })}>{pending ? "กำลังทำ…" : "ยกเลิกบิล"}</button>
      </div>
    </section>
  );

  return (
    <>
      <div className="flex min-h-0 flex-col" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
        <header className="flex min-h-14 items-center gap-3 px-4 pt-3 lg:min-h-[4.5rem] lg:px-7">
          <h1 className="min-w-0 truncate text-[1.375rem] font-bold leading-[1.4] lg:text-[1.625rem]">บิลวันนี้</h1>
          <span className="num ml-auto whitespace-nowrap text-sm text-ink-soft">{count} บิล</span>
          <button type="button" onClick={onClose} className="btn btn-sm shrink-0 lg:!hidden">กลับไปขาย</button>
        </header>
        <div className="grid items-start gap-4 px-4 py-5 lg:grid-cols-[minmax(0,1fr)_25rem] lg:px-7">
          <div className="min-w-0">
            {queue.length > 0 && (
              <div role="status" className="mb-3 flex items-center gap-3 rounded-[18px] bg-mustard-wash px-4 py-3">
                <span className="min-w-0 flex-1"><b className="block text-[0.9375rem]">บิลที่รอส่ง <span className="num">{queue.length}</span> ใบ · <span className="num">฿{baht(waiting)}</span></b><span className="block text-sm text-ink-soft">ห้ามล้างข้อมูลเบราว์เซอร์จนกว่าจะส่งครบ</span></span>
                {onRetry && <button type="button" className="btn shrink-0" onClick={onRetry}>ลองส่งใหม่</button>}
              </div>
            )}
            <label className="sr-only" htmlFor="bill-q">ค้นเลขคิว</label>
            <input id="bill-q" className="field mb-3 w-full" inputMode="numeric" placeholder="ค้นเลขคิว เช่น 25" value={qText} onChange={(e) => search(e.target.value)} />
          {netErr && <p role="alert" className="mb-3 rounded-xl bg-mustard-wash px-3 py-2 text-sm font-semibold text-mustard">{netErr}</p>}
          {rows.length === 0 && (found || queue.length === 0) ? (
              <p className="py-16 text-center text-ink-faint">{found ? "ไม่พบเลขคิวนี้วันนี้" : "ยังไม่มีบิลวันนี้"}</p>
            ) : (
              <ul className={`rounded-[18px] bg-slip px-1.5 py-1 ${card}`}>
                {!found && queue.map((q, i) => (
                  <li key={q.submissionId} className={`flex min-h-14 items-center gap-3 px-3 py-2.5 ${i > 0 ? "border-t border-line" : ""}`}>
                    <span className="num w-16 shrink-0 whitespace-nowrap text-[1.1875rem] font-bold">{q.ticket}</span>
                    <span className="inline-flex min-h-6 shrink-0 items-center whitespace-nowrap rounded-lg px-2 text-xs font-semibold shadow-[inset_0_0_0_1.5px_var(--color-ink-faint)]">รอส่ง</span>
                    <span className="num ml-auto whitespace-nowrap text-sm text-ink-faint">{new Date(q.at).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" })}</span>
                    <b className="num w-24 shrink-0 whitespace-nowrap text-right text-[1.0625rem]">฿{baht(q.total)}</b>
                  </li>
                ))}
                {rows.map(({ b, void: isVoid }, i) => (
                  <li key={b.id} className={i > 0 || (!found && queue.length > 0) ? "border-t border-line" : ""}>
                    <button type="button" disabled={isVoid} aria-pressed={sel?.id === b.id} onClick={() => pick(b)} className={`flex min-h-14 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-150 ${sel?.id === b.id ? "bg-paper-deep" : ""}`}>
                      <span className="num w-16 shrink-0 whitespace-nowrap text-[1.1875rem] font-bold">{b.label}</span>
                      {b.method && <span className={`inline-flex min-h-6 shrink-0 items-center whitespace-nowrap rounded-lg px-2 text-xs font-semibold ${tone(b.method)}`}>{LABEL[b.method] ?? b.method}</span>}
                      <span className="hidden min-w-0 flex-1 truncate text-sm text-ink-soft md:block" title={b.summary}>{b.summary}</span>
                      <span className="num ml-auto whitespace-nowrap text-sm text-ink-faint">{clock(b.paidAt)}</span>
                      {isVoid && <span className="inline-flex min-h-6 shrink-0 items-center whitespace-nowrap rounded-lg bg-chili-wash px-2 text-xs font-semibold text-chili-deep">ยกเลิกแล้ว</span>}
                      <span className="flex-1 md:hidden" />
                      <b className={`num w-24 shrink-0 whitespace-nowrap text-right text-[1.0625rem] ${isVoid ? "line-through opacity-70" : ""}`}>฿{baht(b.total)}</b>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!found && count > bills.length && (
              <button type="button" className="btn mt-3 w-full" disabled={loading} onClick={loadMore}>{loading ? "กำลังโหลด…" : `ดูบิลก่อนหน้า (เหลือ ${count - bills.length})`}</button>
            )}
          </div>
          {!panel && <div className="max-lg:hidden">{empty}</div>}
          {panel && <div className="max-lg:fixed max-lg:inset-x-0 max-lg:bottom-[var(--nav-h)] max-lg:z-30 max-lg:flex max-lg:max-h-[calc(100dvh-var(--nav-h)-0.75rem)] max-lg:flex-col max-lg:rounded-t-[28px] short:bottom-0 short:left-16 short:max-h-[100dvh] max-lg:bg-paper max-lg:p-3 max-lg:shadow-[0_-8px_28px_rgb(43_33_26/.22)]">{panel}</div>}
        </div>
      </div>
    </>
  );
}
