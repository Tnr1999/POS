"use client";

import { useState, useSyncExternalStore } from "react";
import { btConnect, btInfo, btQueue, btStatus, btSupported, decodeStatus, isStatusByte, setStatusWorks, statusWorks, thaiReason } from "@/lib/print/bluetooth";

const NAMES = { 1: "สถานะเครื่อง", 2: "สถานะออฟไลน์ (ฝา/กระดาษ)", 3: "ข้อผิดพลาด", 4: "เซ็นเซอร์กระดาษ" } as const;
type Row = { n: 1 | 2 | 3 | 4; hex: string; says: string; silent: boolean; valid: boolean };

/** Asks the printer how it is (DLE EOT 1-4). Nothing is printed, no paper is used. */
export function StatusProbe() {
  const supported = useSyncExternalStore(() => () => {}, () => btSupported(), () => null);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [err, setErr] = useState("");
  const [on, setOn] = useState(() => statusWorks());
  const [via, setVia] = useState("");

  const ask = async () => {
    if (busy) return;
    setBusy(true); setErr(""); setRows([]);
    try {
      const out: Row[] = [];
      await btQueue(async () => {
        const c = await btConnect(false);
        for (const n of [1, 2, 3, 4] as const) {
          const r = await btStatus(c, n, 800);
          const b = r.bytes;
          const valid = !!b && b.length === 1 && isStatusByte(b[0]);
          out.push({ n, hex: b ? b.map((x) => `0x${x.toString(16).padStart(2, "0")}`).join(" ") + ` (${b.map((x) => x.toString(2).padStart(8, "0")).join(" ")}) · ${b.length} ไบต์` : "—", says: b ? (valid ? decodeStatus(n, b[0]).lines.join(" · ") : "ตอบไม่ตรงมาตรฐาน อ่านความหมายไม่ได้") : r.why, silent: !b, valid });
          setRows([...out]);
        }
      });
      const good = out.every((r) => r.valid); // only a proper answer to all four turns the booth check on; anything else switches it off
      setStatusWorks(good); setOn(good); setVia(btInfo().notify);
    } catch (e) { setErr(`ถามไม่สำเร็จ: ${thaiReason(e)}`); }
    finally { setBusy(false); }
  };

  return (
    <section className="mx-auto mt-6 max-w-xl rounded-2xl bg-slip p-4 shadow-[0_0_0_1px_var(--color-edge)]">
      <h2 className="text-lg font-bold leading-[1.4]">ถามสถานะเครื่องพิมพ์ (ไม่ใช้กระดาษ)</h2>
      <p className="mt-1 text-sm leading-normal text-ink-soft">ส่งคำสั่งถามสถานะ 4 ข้อ แล้วดูว่าเครื่องตอบอะไรกลับมา ถ้าเครื่องตอบ ปุ่ม &quot;พิมพ์บิล&quot; ในหน้ารับเงินจะถามสถานะหลังพิมพ์ แล้วบอกว่ากระดาษหมดหรือไม่ ถ้าเครื่องเงียบ ปุ่มจะบอกแค่ &quot;ส่งไปเครื่องพิมพ์แล้ว&quot; ต้องต่อเครื่องไว้แล้วในหน้าลองพิมพ์ด้านบน (กดเลือกเครื่องก่อน)</p>
      <button type="button" className="btn btn-lg mt-3 w-full" onClick={() => void ask()} disabled={busy || supported === false}>{busy ? "กำลังถาม…" : "ถามสถานะเครื่อง"}</button>
      {supported === false && <p className="mt-2 text-sm font-semibold text-chili-deep">เบราว์เซอร์นี้ไม่มีบลูทูธ ใช้ Bluefy บน iPhone หรือ Chrome บน Android</p>}
      {err && <p role="alert" className="mt-2 text-sm font-semibold text-chili-deep">{err}</p>}
      {rows.length > 0 && (
        <table className="mt-3 w-full text-left text-sm">
          <thead><tr className="text-ink-soft"><th className="py-1 pr-2 font-semibold">คำถาม</th><th className="py-1 pr-2 font-semibold">ไบต์ที่ตอบ</th><th className="py-1 font-semibold">แปลว่า</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.n} className="border-t border-line align-top"><td className="py-1 pr-2">{r.n}. {NAMES[r.n]}</td><td className="num py-1 pr-2 break-all">{r.hex}</td><td className={`py-1 ${r.valid ? "font-semibold" : "text-ink-soft"}`}>{r.says}</td></tr>)}</tbody>
        </table>
      )}
      {via && <p className="num mt-2 break-all text-xs text-ink-soft">ช่องที่ตอบกลับ: {via}</p>}
      <p className="mt-3 text-sm font-semibold leading-normal">การถามสถานะในปุ่มพิมพ์บิล: {on ? "เปิด (เครื่องตอบถูกรูปแบบ)" : "ปิด (เครื่องยังไม่เคยตอบถูกรูปแบบ)"}</p>
      {on && <button type="button" className="btn mt-2 w-full" onClick={() => { setStatusWorks(false); setOn(false); }}>ปิดการถามสถานะ</button>}
    </section>
  );
}
