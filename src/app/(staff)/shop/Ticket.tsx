"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ConfirmButton } from "@/components/forms";
import { IconClose, IconPlus, IconUndo, StatusMark, STATUS_TEXT } from "@/components/icons";
import { useToast } from "@/components/Toast";
import { baht } from "@/lib/money";
import { ageMinutes, ageText, clock } from "@/lib/time";
import { useNow } from "@/lib/useNow";
import type { BoardItem, BoardOrder } from "@/server/live";
import { cancelItemAction, cancelOrderAction, stepItemAction } from "./actions";

const NEXT_LABEL = { PENDING: "เริ่มทำ", PREPARING: "เสิร์ฟแล้ว", SERVED: "", CANCELLED: "" } as const;
const LATE_AFTER_MIN = 15;

export function Ticket({ order, href, onPay, refresh }: { order: BoardOrder; href: string; onPay: () => void; refresh: () => Promise<void> }) {
  const now = useNow();
  const toast = useToast();
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [, start] = useTransition();

  const waiting = order.items.filter((i) => i.status === "PENDING");
  const oldestWaiting = waiting[0] ? ageMinutes(waiting[0].createdAt, now) : 0;
  const late = oldestWaiting >= LATE_AFTER_MIN;
  const fromCustomer = waiting.some((i) => i.source === "CUSTOMER");
  const subtotal = order.items.reduce((s, i) => s + i.price * i.qty, 0);
  const title = order.tableName ?? "กลับบ้าน";

  function mark(id: string, on: boolean) {
    setBusy((s) => {
      const n = new Set(s);
      if (on) n.add(id); else n.delete(id);
      return n;
    });
  }

  function step(item: BoardItem, dir: "forward" | "back") {
    if (busy.has(item.id)) return;
    mark(item.id, true);
    start(async () => {
      const r = await stepItemAction(item.id, item.status, dir);
      if (!r.ok) toast(r.error, "error");
      await refresh(); // whatever happened, show the truth
      mark(item.id, false);
    });
  }

  return (
    <article className={`ticket ${late ? "ticket-urgent" : ""}`} aria-label={`บิล ${title}`}>
      <header className="flex items-start gap-3 px-4 pt-4">
        <div className="min-w-0 flex-1">
          <h2 className="display truncate text-[1.7rem] leading-none">{title}</h2>
          <p className="num mt-1.5 text-sm text-ink-faint">
            #{order.no} · เปิด {clock(order.createdAt)}
          </p>
        </div>
        <div className="text-right">
          {waiting.length > 0 && (
            <p className={`num display text-sm ${late ? "text-chili" : "text-ink-soft"}`}>
              {oldestWaiting < 1 ? "เพิ่งสั่ง" : `รอ ${ageText(oldestWaiting)}`}
            </p>
          )}
          {fromCustomer && <p className="mt-1 inline-block rounded-sm bg-chili-wash px-1.5 text-xs font-bold text-chili-deep">ลูกค้าสั่งเอง</p>}
        </div>
      </header>

      {order.note && <p className="mx-4 mt-2 rounded-sm bg-mustard-wash px-2 py-1 text-sm">{order.note}</p>}

      <hr className="rule-dash mx-4 mt-3" />

      <ul className="px-2 py-1">
        {order.items.map((it) => (
          <li key={it.id} className="flex items-stretch gap-1">
            <button
              type="button"
              onClick={() => step(it, "forward")}
              disabled={it.status === "SERVED" || busy.has(it.id)}
              className="flex min-h-[3.25rem] min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-1.5 text-left enabled:hover:bg-paper-deep disabled:cursor-default"
              aria-label={it.status === "SERVED" ? `${it.name} ${STATUS_TEXT[it.status]}` : `${it.name} ${STATUS_TEXT[it.status]} — แตะเพื่อ${NEXT_LABEL[it.status]}`}
            >
              <StatusMark status={it.status} size={24} />
              <span className="min-w-0 flex-1">
                <span className="block leading-snug">
                  <span className="num display">{it.qty}×</span> {it.name}
                </span>
                {it.note && <span className="block text-sm text-chili-deep">{it.note}</span>}
                <span className="block text-xs text-ink-faint">
                  {STATUS_TEXT[it.status]}
                  {it.status !== "SERVED" && ` · แตะ = ${NEXT_LABEL[it.status]}`}
                </span>
              </span>
              <span className="num shrink-0 text-ink-soft">{baht(it.price * it.qty)}</span>
            </button>
            {it.status === "SERVED" || it.status === "PREPARING" ? (
              <button type="button" className="btn btn-quiet !min-h-11 !w-11 !p-0 self-center" onClick={() => step(it, "back")} disabled={busy.has(it.id)} aria-label={`ย้อนสถานะ ${it.name}`} title="ย้อนสถานะ">
                <IconUndo width={18} height={18} />
              </button>
            ) : (
              <ConfirmButton
                className="btn btn-quiet !min-h-11 !w-11 !p-0 self-center"
                label={<IconClose width={18} height={18} aria-label={`ยกเลิก ${it.name}`} />}
                title="ยกเลิกรายการนี้?"
                message={`ยกเลิก ${it.qty}× ${it.name} ออกจากบิล ${title} (ถ้าตัดสต็อกไว้จะคืนให้)`}
                confirmLabel="ยกเลิกรายการ"
                onConfirm={async () => {
                  const r = await cancelItemAction(it.id);
                  await refresh();
                  return r.ok ? { ok: true, message: r.changed ? "ยกเลิกรายการแล้ว" : "รายการนี้เปลี่ยนไปแล้ว" } : { ok: false, error: r.error };
                }}
              />
            )}
          </li>
        ))}
      </ul>

      <hr className="rule-dash mx-4" />

      <footer className="flex flex-wrap items-center gap-2 px-4 py-3">
        <div className="mr-auto shrink-0">
          <p className="text-xs text-ink-faint">รวม</p>
          <p className="num display whitespace-nowrap text-2xl leading-none">฿{baht(subtotal)}</p>
        </div>
        <ConfirmButton
          className="btn btn-quiet btn-sm"
          label="ยกเลิกบิล"
          title={`ยกเลิกบิล ${title}?`}
          message="รายการที่ยังไม่เสิร์ฟจะถูกยกเลิกและคืนสต็อก บิลนี้จะหายจากหน้าขาย"
          confirmLabel="ยกเลิกทั้งบิล"
          onConfirm={async () => {
            const r = await cancelOrderAction(order.id);
            await refresh();
            return r.ok ? { ok: true, message: "ยกเลิกบิลแล้ว" } : { ok: false, error: r.error };
          }}
        />
        <Link className="btn" href={href}>
          <IconPlus width={18} height={18} /> เพิ่ม
        </Link>
        <button className="btn btn-pay" onClick={onPay} disabled={subtotal === 0}>คิดเงิน</button>
      </footer>
    </article>
  );
}
