"use client";

import { useEffect, useRef, useState } from "react";
import { QrSvg } from "@/components/QrSvg";
import { Sheet } from "@/components/Sheet";
import { useToast } from "@/components/Toast";
import { closeEmptyTableAction, openTableAction, reprintQrAction, rotateQrAction, tableQrAction } from "./actions";

const NET = "เน็ตหลุด ลองอีกครั้ง";

type Ses = { id: string; askedAt: string | null; printedAt: string | null } | null;

/**
 * Opening a table and its QR, on one sheet.
 *  - no session yet: "open the table" (print the QR at the counter, or not);
 *  - open: the QR on this screen (a customer can scan it right here), how the slip is doing, and print again / new QR.
 * `session` is the live one from the floor data, so "printed" appears by itself.
 */
export function TableQrSheet({ table, session, onClose, onOrder, onChanged }: {
  table: { id: string; name: string };
  session: Ses;
  onClose: () => void;
  /** start taking the order (floor plan only) */
  onOrder?: () => void;
  /** something changed on the server: read the floor again now */
  onChanged?: () => void;
}) {
  const toast = useToast();
  const [url, setUrl] = useState<string | null>(null);
  const [asked, setAsked] = useState(false); // this sheet asked for a slip
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [late, setLate] = useState(false); // 8 s and still no slip
  const sid = session?.id ?? null;
  // the connection is back (or the live data moved on): a "net dropped" message must not stay
  useEffect(() => {
    const clear = () => setError((e) => (e === NET ? null : e));
    window.addEventListener("online", clear);
    return () => window.removeEventListener("online", clear);
  }, []);
  const stamp = `${session?.id}|${session?.askedAt}|${session?.printedAt}`;
  useEffect(() => { void Promise.resolve().then(() => setError((e) => (e === NET ? null : e))); }, [stamp]);

  // an already open table: fetch its QR (the floor data never carries the token)
  useEffect(() => {
    if (!sid) return;
    let live = true;
    tableQrAction(sid).then((r) => { if (!live) return; if (r.ok) setUrl(r.url); else setError(r.error); }, () => { if (live) setError(NET); });
    return () => { live = false; };
  }, [sid]);

  const printed = !!session?.printedAt && !!session.askedAt && session.printedAt >= session.askedAt;
  const waiting = (asked || !!session?.askedAt) && !printed;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!waiting) { void Promise.resolve().then(() => setLate(false)); return; }
    timer.current = setTimeout(() => setLate(true), 8000);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [waiting, session?.askedAt]);

  async function open(print: boolean) {
    setBusy(true); setError(null);
    const r = await openTableAction(table.id, print).catch(() => null);
    setBusy(false);
    if (!r) { setError(NET); return; }
    if (!r.ok) { setError(r.error); return; }
    setUrl(r.url); setAsked(print); setLate(false); onChanged?.();
  }
  async function again() {
    if (!sid) return;
    setBusy(true); setError(null); setLate(false);
    const r = await reprintQrAction(sid).catch(() => null);
    setBusy(false);
    if (!r) { setError(NET); return; }
    if (!r.ok) setError(r.error); else { setAsked(true); toast("ส่งไปพิมพ์อีกใบแล้ว"); onChanged?.(); }
  }
  async function rotate() {
    if (!sid) return;
    if (!window.confirm(`ออก QR ใหม่ให้ ${table.name}?\nใบเก่าใช้ไม่ได้ทันที บิลอยู่ครบ`)) return;
    setBusy(true); setError(null); setLate(false);
    const r = await rotateQrAction(sid).catch(() => null);
    setBusy(false);
    if (!r) { setError(NET); return; }
    if (!r.ok) { setError(r.error); return; }
    setUrl(r.url); setAsked(true); toast("ออก QR ใหม่แล้ว ใบเก่าใช้ไม่ได้แล้ว"); onChanged?.();
  }
  async function closeEmpty() {
    if (!window.confirm(`ปิด${table.name}?\nยังไม่มีรายการ QR ใบนี้จะใช้ไม่ได้`)) return;
    setBusy(true);
    const r = await closeEmptyTableAction(table.id).catch(() => null);
    setBusy(false);
    if (!r) { setError(NET); return; }
    if (!r.ok) { setError(r.error); return; }
    toast(`${table.name} ว่างแล้ว ใบ QR ใช้ไม่ได้แล้ว`);
    onChanged?.();
    onClose();
  }

  // this sheet saw the table open, and the live data now says it is not: another phone closed it (or it was paid)
  const seen = useRef(false);
  const [closedElsewhere, setClosedElsewhere] = useState(false);
  useEffect(() => {
    if (sid) seen.current = true;
    else if (seen.current) void Promise.resolve().then(() => setClosedElsewhere(true));
  }, [sid]);
  const isOpen = !closedElsewhere && (!!sid || !!url);
  return (
    <Sheet open onClose={onClose} title={closedElsewhere ? `${table.name} ปิดแล้ว` : isOpen ? `${table.name} เปิดแล้ว` : `เปิด${table.name}`} dismissible={!busy}>
      <div className="grid gap-3">
        {closedElsewhere ? (
          <>
            <p role="status" className="rounded-xl bg-chili-wash px-3 py-2.5 font-semibold leading-[1.5] text-chili-deep">โต๊ะนี้ปิดแล้ว QR ใบนี้ใช้ไม่ได้แล้ว</p>
            <button type="button" className="btn btn-brand btn-lg w-full" onClick={onClose}>กลับผังโต๊ะ</button>
          </>
        ) : !isOpen ? (
          <>
            <p className="leading-[1.5] text-ink-soft">เปิดโต๊ะแล้วได้ QR ใหม่ของรอบนี้ ปิดโต๊ะแล้วใบนั้นใช้ไม่ได้</p>
            {error && <p role="alert" className="rounded-xl bg-chili-wash px-3 py-2.5 font-bold text-chili-deep">{error}</p>}
            <button type="button" className="btn btn-brand btn-lg w-full" onClick={() => open(true)} disabled={busy}>เปิดโต๊ะ พิมพ์ QR</button>
            <button type="button" className="btn btn-lg w-full" onClick={() => open(false)} disabled={busy}>เปิดโต๊ะ ไม่พิมพ์</button>
            <button type="button" className="btn btn-quiet w-full underline underline-offset-4" onClick={onClose} disabled={busy}>ยกเลิก</button>
          </>
        ) : (
          <>
            <div className="mx-auto w-[11.875rem] rounded-2xl bg-white p-3.5 shadow-[0_0_0_1px_rgb(47_39_32/.08)]">
              {url ? <QrSvg text={url} label={`QR ${table.name}`} className="[&>svg]:block [&>svg]:h-auto [&>svg]:w-full" /> : <div className="aspect-square" aria-hidden="true" />}
            </div>
            {!(asked || session?.askedAt) ? (
              <p className="rounded-xl bg-paper-deep px-3 py-2.5 text-[0.9375rem] leading-[1.5]" role="status">ให้ลูกค้าสแกนจากจอนี้ได้</p>
            ) : printed ? (
              <p className="rounded-xl bg-herb-wash px-3 py-2.5 text-[0.9375rem] font-semibold leading-[1.5] text-herb" role="status">ส่งไปเครื่องพิมพ์ที่เคาน์เตอร์แล้ว</p>
            ) : late ? (
              <p className="rounded-xl bg-chili-wash px-3 py-2.5 text-[0.9375rem] font-semibold leading-[1.5] text-chili-deep" role="status">ใบยังไม่ออก ให้ลูกค้าสแกนจอนี้ได้เลย</p>
            ) : (
              <p className="rounded-xl bg-paper-deep px-3 py-2.5 text-[0.9375rem] leading-[1.5]" role="status">กำลังส่งไปพิมพ์ที่เคาน์เตอร์</p>
            )}
            {error && <p role="alert" className="font-bold text-chili-deep">{error}</p>}
            {onOrder && <button type="button" className="btn btn-brand btn-lg w-full" onClick={onOrder}>รับออเดอร์</button>}
            <button type="button" className="btn w-full" onClick={again} disabled={busy}>พิมพ์อีกใบ</button>
            <button type="button" className="btn w-full" onClick={rotate} disabled={busy}>เปลี่ยน QR ใบเก่าใช้ไม่ได้</button>
            {!onOrder && <button type="button" className="btn btn-quiet w-full underline underline-offset-4" onClick={onClose}>ปิด</button>}
            {onOrder && <button type="button" className="btn btn-quiet w-full underline underline-offset-4" onClick={onClose}>กลับผังโต๊ะ</button>}
            {!onOrder && <button type="button" className="btn btn-quiet w-full text-chili-deep" onClick={closeEmpty} disabled={busy}>ปิดโต๊ะ เปิดผิด</button>}
          </>
        )}
      </div>
    </Sheet>
  );
}
