"use client";

import { useState, useTransition } from "react";
import { Sheet } from "@/components/Sheet";
import { useToast } from "@/components/Toast";
import { VOID_REASONS } from "@/lib/voidReasons";

/** Cancelling a paid bill: pick why (it goes in the history), then confirm. */
export function VoidSheet({ open, onClose, label, total, onConfirm, body, verb = "ยกเลิกบิล" }: {
  open: boolean; onClose: () => void; label: string; total: string; body?: string; verb?: string;
  onConfirm: (reason: string) => Promise<{ ok: boolean; error?: string; message?: string }>;
}) {
  const [reason, setReason] = useState<string>("");
  const [other, setOther] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();
  const why = reason === "อื่นๆ" ? other.trim() : reason;

  return (
    <Sheet
      open={open}
      onClose={() => !pending && onClose()}
      title={`${verb} ${label}?`}
      footer={
        <div className="flex gap-3">
          <button className="btn btn-lg flex-1" onClick={onClose} disabled={pending}>ไม่ทำ</button>
          <button
            className="btn btn-danger-solid btn-lg flex-1"
            disabled={pending || !why}
            onClick={() => start(async () => {
              const r = await onConfirm(why);
              if (!r.ok) { setError(r.error ?? "ทำรายการไม่สำเร็จ"); return; }
              toast(r.message ?? "เรียบร้อย");
              onClose();
            })}
          >{pending ? "กำลังทำ…" : verb}</button>
        </div>
      }
    >
      <p>{body ?? `คืนเงิน ฿${total} ให้ลูกค้า บิลนี้จะไม่ถูกนับในยอดขาย และสต็อกที่ตัดไปจะกลับคืน`}</p>
      <p className="mt-4 text-sm font-medium">เหตุผล</p>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="เหตุผลที่ยกเลิก">
        {[...VOID_REASONS, "อื่นๆ"].map((r) => (
          <button key={r} className="chip" aria-pressed={reason === r} onClick={() => { setReason(r); setError(null); }}>{r}</button>
        ))}
      </div>
      {reason === "อื่นๆ" && (
        <div className="mt-3">
          <label className="sr-only" htmlFor="void-other">เหตุผลอื่นๆ</label>
          <input id="void-other" className="field" maxLength={100} placeholder="พิมพ์เหตุผลสั้นๆ" value={other} onChange={(e) => setOther(e.target.value)} />
        </div>
      )}
      {error && <p role="alert" className="mt-3 font-bold text-chili-deep">{error}</p>}
    </Sheet>
  );
}
