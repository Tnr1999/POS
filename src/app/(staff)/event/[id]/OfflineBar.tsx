"use client";

import { useState } from "react";
import { Sheet } from "@/components/Sheet";
import { baht } from "@/lib/money";
import { pendingTotal, type OfflineSale, type SyncedSale } from "@/lib/boothOffline";

import { DEVICE_NUMBERS } from "@/lib/boothOffline";

type Props = {
  deviceNo: number | null; onDevice: (n: number) => void;
  online: boolean; syncing: boolean; queue: OfflineSale[]; synced: SyncedSale[];
  onRetry: (submissionId: string, accept?: boolean) => void;
  onAck: () => void;
  /** the number belongs to the signed-in seller and cannot be changed here */
  locked: boolean; taken: number[];
};

/**
 * Always-visible status for booth offline selling. Silent when everything is normal;
 * amber while there is no connection or sales are waiting; red when the server refused a saved sale.
 */
export function OfflineBar({ online, syncing, queue, synced, onRetry, deviceNo, onDevice, onAck, locked, taken }: Props) {
  const [open, setOpen] = useState(false);
  const held = queue.filter((s) => s.state === "held");
  const waiting = queue.length;
  const notices = synced.filter((x) => x.notice && !x.seen);
  if (online && waiting === 0 && notices.length === 0) return null;
  const red = held.length > 0 || notices.length > 0;
  const tone = red ? "bg-chili-wash text-chili-deep" : "bg-mustard-wash text-ink";
  return (
    <>
      <div role="status" aria-live="polite" className={`${tone} no-print flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm font-medium`}>
        <span className="font-semibold">{online ? (syncing ? "กำลังส่งบิลที่ค้าง…" : waiting === 0 ? "ส่งบิลครบแล้ว แต่มีเรื่องต้องตรวจ" : "กลับมาออนไลน์แล้ว") : "ออฟไลน์ — ขายต่อได้ ระบบเก็บบิลไว้ในเครื่อง"}</span>
        {waiting > 0 && <span className="num">รอส่ง {waiting} บิล · ฿{baht(pendingTotal(queue))}</span>}
        {held.length > 0 && <span>มี {held.length} บิลที่ต้องตรวจ</span>}
        {notices.length > 0 && <span>{notices.length} เรื่องที่ต้องตรวจ</span>}
        {(waiting > 0 || notices.length > 0) && <button type="button" className="btn btn-sm ml-auto" onClick={() => setOpen(true)}>ดูรายการ</button>}
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title="บิลที่รอส่ง">
        <div className="grid gap-3">
          {locked ? (
            <p className="text-sm font-semibold">เลขเครื่องของคุณคือ {deviceNo} <span className="font-normal text-ink-soft">· เลขคิวตอนออฟไลน์จะขึ้นต้นด้วยเลขนี้ เช่น {deviceNo}-01 ผูกกับคุณ เจ้าของเป็นคนตั้ง</span></p>
          ) : (
            <div>
              <p className="text-sm font-semibold">เครื่องนี้คือเครื่องที่ {deviceNo ?? "—"} <span className="font-normal text-ink-soft">· เลขคิวออฟไลน์จะขึ้นต้นด้วยเลขนี้ เช่น {deviceNo ?? 1}-01 แต่ละเครื่องต้องใช้เลขไม่ซ้ำกัน</span></p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {DEVICE_NUMBERS.map((n) => <button key={n} type="button" disabled={taken.includes(n)} aria-pressed={deviceNo === n} className={`btn h-11 w-11 !p-0 num ${deviceNo === n ? "btn-brand" : ""}`} onClick={() => onDevice(n)}>{n}</button>)}
              </div>
            </div>
          )}
          <p className="text-sm text-ink-soft">บิลเหล่านี้รับเงินและส่งของแล้ว แต่ยังไม่เข้าระบบ ห้ามล้างข้อมูลเบราว์เซอร์หรือปิดแอปก่อนส่งครบ เรียกลูกค้าด้วยเลขที่อยู่บนใบของเขาต่อไป ไม่ต้องแปลง (เลขในระบบจะออกตอนส่งสำเร็จ ใช้อ้างอิงบิลเท่านั้น)</p>
          {queue.length === 0 && <p className="text-sm text-ink-faint">ไม่มีบิลค้าง</p>}
          {notices.length > 0 && <button type="button" className="btn btn-brand" onClick={() => { onAck(); setOpen(false); }}>รับทราบเรื่องที่ต้องตรวจ ({notices.length})</button>}
          <ul className="divide-y divide-line">
            {queue.map((s) => (
              <li key={s.submissionId} className="py-3">
                <div className="flex items-baseline gap-3">
                  <span className="num display whitespace-nowrap text-xl font-bold">{s.ticket}</span>
                  <span className="num text-sm text-ink-soft">{new Date(s.at).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}</span>
                  <span className="num ml-auto font-semibold">฿{baht(s.total)}</span>
                </div>
                <p className="mt-0.5 text-sm text-ink-soft">{s.lines.reduce((n, l) => n + l.qty, 0)} ชิ้น · {s.state === "held" ? "ต้องตรวจ" : online ? "กำลังส่ง" : "รอส่ง"}</p>
                {s.state === "held" && (
                  <div className="mt-2 rounded-xl bg-chili-wash p-3 text-sm text-chili-deep">
                    <p role="alert">{s.error}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" className="btn btn-sm" onClick={() => onRetry(s.submissionId)}>ลองส่งใหม่</button>
                      {s.code === "PRICE_CHANGED" && (
                        <button type="button" className="btn btn-sm btn-brand" onClick={() => { if (window.confirm(`บันทึกบิล ${s.ticket} ตามที่เก็บเงินจริง ฿${baht(s.total)} ?\nระบบจะจดชื่อคนทำไว้ในประวัติรายการสำคัญ`)) onRetry(s.submissionId, true); }}>บันทึกตามราคาที่เก็บจริง ฿{baht(s.total)}</button>
                      )}
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {synced.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-ink-faint">ส่งแล้วล่าสุด</p>
              <ul className="num mt-1 text-sm text-ink-soft">
                {synced.map((s) => <li key={s.ticket + s.at}>{s.ticket} → เลขในระบบ <strong className="text-ink">{s.label}</strong> · ฿{baht(s.total)}{s.notice && <span role="alert" className="block font-semibold text-chili-deep">{s.notice}</span>}</li>)}
              </ul>
            </div>
          )}
        </div>
      </Sheet>
    </>
  );
}
