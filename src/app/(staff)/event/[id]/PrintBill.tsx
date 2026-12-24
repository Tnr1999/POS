"use client";

import { useCallback, useEffect, useState } from "react";
import { IconPrint } from "@/components/icons";
import { renderBoothBill } from "@/lib/print/booth/render";
import type { Bill } from "@/lib/print/common";
import { boothReceiptAction } from "../actions";

/** What the done screen knows about a sale made with no signal (nothing is on the server yet). */
export type PrintOffline = { queueLabel: string; total: number; change: number; paid: { method: "CASH" | "PROMPTPAY"; amount: number }[]; bill: { name: string; qty: number; sum: number }[] };

const FOOT = "ขอบคุณที่มาอุดหนุนครับ";
const MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const when = (d: Date) => { const l = new Date(d.getTime() + 7 * 3600_000); return `${l.getUTCDate()} ${MON[l.getUTCMonth()]} ${String((l.getUTCFullYear() + 543) % 100).padStart(2, "0")} ${String(l.getUTCHours()).padStart(2, "0")}:${String(l.getUTCMinutes()).padStart(2, "0")}`; };

/** Same picture for a saved bill (read back from the server) and for one still on this device. */
async function draw(orderId: string, boothName: string, off: PrintOffline | null): Promise<string> {
  if (off) {
    const s = off.bill.reduce((n, b) => n + b.sum, 0), extra = off.total - s;
    const cash = off.paid.filter((p) => p.method === "CASH").reduce((n, p) => n + p.amount, 0), got = cash + off.change;
    const bill: Bill = {
      by: "", at: when(new Date()), k: off.queueLabel, off: true,
      it: off.bill.map((b) => ({ q: b.qty, n: b.name, p: b.sum / b.qty / 100 })),
      exact: { s, d: extra < 0 ? -extra : 0, v: extra > 0 ? extra : 0, t: off.total },
      pay: off.paid.length > 1 ? off.paid.map((p) => [p.method === "CASH" ? "เงินสด" : "โอน", p.amount / 100]) : [[off.paid[0]?.method === "CASH" ? "เงินสด" : "โอน", off.total / 100]],
      ...(cash > 0 ? { got: got / 100 } : {}),
    };
    return renderBoothBill(bill, boothName, FOOT);
  }
  const r = await boothReceiptAction(orderId);
  if (!r.ok) throw new Error(r.error);
  const x = r.receipt, cashPays = x.pays.filter((p) => p.method === "CASH"), cashGot = cashPays.reduce((n, p) => n + p.received, 0);
  const bill: Bill = {
    no: String(x.no).padStart(4, "0"), by: "", at: when(new Date(x.paidAt)), k: x.queueLabel, svcBp: x.serviceBp,
    it: x.items.map((i) => ({ q: i.qty, n: i.name, p: i.price / 100, ...(i.note ? { o: i.note } : {}) })),
    exact: { s: x.subtotal, d: x.discount, v: x.service, t: x.total },
    pay: x.pays.length > 1 ? x.pays.map((p) => [p.method === "CASH" ? "เงินสด" : "โอน", p.amount / 100]) : [[(x.payMethod ?? x.pays[0]?.method) === "CASH" ? "เงินสด" : "โอน", x.total / 100]],
    ...(cashPays.length ? { got: (x.pays.length > 1 ? cashGot : x.received) / 100 } : {}),
  };
  return renderBoothBill(bill, x.boothName.trim().startsWith("บูธ") ? x.boothName.trim() : `บูธ ${x.boothName}`, x.footer || FOOT);
}

const toFile = async (dataUrl: string, name: string) => new File([await (await fetch(dataUrl)).blob()], name, { type: "image/png" });

/**
 * "พิมพ์บิล": the picture is drawn BEFORE the tap (iOS refuses a share started after waiting), then the tap opens the share sheet
 * with the PNG so the printer app can take it. Closing the sheet or a failure never blocks the screen.
 */
export function PrintBill({ orderId, boothName, offline }: { orderId: string; boothName: string; offline: PrintOffline | null }) {
  const [st, setSt] = useState<"drawing" | "ready" | "failed">("drawing");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [fallback, setFallback] = useState(false);
  const [tries, setTries] = useState(0);
  const [off] = useState(offline); // a finished sale never changes
  useEffect(() => {
    let live = true;
    draw(orderId, boothName, off).then(async (png) => {
      const f = await toFile(png, `bill-${(off?.queueLabel ?? orderId).replace(/[^\w-]/g, "")}.png`);
      if (live) { setFile(f); setUrl(png); setSt("ready"); }
    }).catch(() => { if (live) setSt("failed"); });
    return () => { live = false; };
  }, [orderId, boothName, off, tries]);
  const press = useCallback(async () => {
    if (st === "failed") { setSt("drawing"); setTries((n) => n + 1); return; }
    if (!file || !url) return;
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch (e) {
      if ((e as { name?: string }).name === "AbortError") return; // the sheet was closed: nothing to say
    }
    setFallback(true); // cannot share a file here: show the picture to save by long-press
  }, [st, file, url]);
  return (
    <div className="mt-6 max-sm:mt-auto">
      <button type="button" className="btn btn-lg w-full" onClick={press} disabled={st === "drawing"} aria-busy={st === "drawing"}>
        <IconPrint width={20} height={20} aria-hidden="true" />
        {st === "drawing" ? "กำลังเตรียมบิล…" : st === "failed" ? "เตรียมบิลไม่สำเร็จ · ลองอีกครั้ง" : "พิมพ์บิล"}
      </button>
      {fallback && url && (
        <div className="mt-3 rounded-2xl bg-paper-deep p-3" role="status">
          <p className="text-sm leading-normal text-ink-soft">เครื่องนี้แชร์ไฟล์ตรงๆ ไม่ได้ กดค้างที่รูป แล้วเลือกบันทึกหรือแชร์ไปแอปเครื่องพิมพ์</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="บิลที่จะพิมพ์" className="mx-auto mt-2 max-h-64 w-auto bg-white" />
          <button type="button" className="btn mt-2 w-full" onClick={() => setFallback(false)}>ปิดรูป</button>
        </div>
      )}
    </div>
  );
}
