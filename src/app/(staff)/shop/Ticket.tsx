"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ConfirmButton } from "@/components/forms";
import { IconClose, IconPlus, IconUndo, STATION_TEXT, StatusMark, STATUS_TEXT } from "@/components/icons";
import { useToast } from "@/components/Toast";
import { baht } from "@/lib/money";
import { ageMinutes, ageText, clock } from "@/lib/time";
import { Badge } from "@/components/ui";
import { useNow } from "@/lib/useNow";
import type { BoardItem, BoardOrder } from "@/server/live";
import { cancelItemAction, cancelOrderAction, stepItemAction } from "./actions";

const NEXT_LABEL = { PENDING: "เริ่มทำ", PREPARING: "ทำเสร็จ", READY: "เสิร์ฟแล้ว", SERVED: "", CANCELLED: "" } as const;
const LATE_AFTER_MIN = 15;

export function Ticket({ order, href, onPay, refresh }: { order: BoardOrder; href: string; onPay: () => void; refresh: () => Promise<void> }) {
  const now = useNow();
  const toast = useToast();
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [, start] = useTransition();

  const waiting = order.items.filter((i) => i.status === "PENDING");
  const oldestWaiting = waiting[0] ? ageMinutes(waiting[0].createdAt, now) : 0;
  const late = oldestWaiting >= LATE_AFTER_MIN;
  const ready = order.items.filter((i) => i.status === "READY");
  const mixed = new Set(order.items.map((i) => i.station)).size > 1;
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
          <h2 className="display truncate text-2xl leading-none">{title}</h2>
          <p className="num mt-1.5 text-sm text-ink-faint">
            #{order.no} · เปิด {clock(order.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-start justify-end gap-1">
          {waiting.length > 0 && (
            <Badge tone={late ? "danger" : "warn"} className="num">{oldestWaiting < 1 ? "เพิ่งสั่ง" : `รอ ${ageText(oldestWaiting)}`}</Badge>
          )}
          {ready.length > 0 && <Badge tone="info" className="num">รอเสิร์ฟ {ready.length}</Badge>}
          {fromCustomer && <Badge tone="info">ลูกค้าสั่งเอง</Badge>}
          {waiting.length === 0 && order.items.some((i) => i.status !== "SERVED") === false && <Badge tone="ok">รอเก็บเงิน</Badge>}
        </div>
      </header>

      {order.note && <p className="mx-4 mt-2 rounded-sm bg-mustard-wash px-2 py-1 text-sm">{order.note}</p>}

      <hr className="rule mx-4 mt-3" />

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
                  <span className="num display">{it.qty}×</span> <span className="[overflow-wrap:anywhere]">{it.name}</span>
                </span>
                {it.note && <span className="block text-sm text-chili-deep">{it.note}</span>}
                <span className="block text-xs text-ink-faint">
                  {mixed && `${STATION_TEXT[it.station]} · `}{STATUS_TEXT[it.status]}
                  {it.status !== "SERVED" && ` · แตะ = ${NEXT_LABEL[it.status]}`}
                </span>
              </span>
              <span className="num shrink-0 text-ink-soft">฿{baht(it.price * it.qty)}</span>
            </button>
            {it.status === "SERVED" || it.status === "PREPARING" || it.status === "READY" ? (
              <button type="button" className="btn btn-quiet !min-h-11 !w-11 !p-0 self-center" onClick={() => step(it, "back")} disabled={busy.has(it.id)} aria-label={`ย้อนสถานะ ${it.name}`} title="ย้อนสถานะ">
                <IconUndo width={18} height={18} />
              </button>
            ) : (
              <ConfirmButton
                className="btn btn-quiet !min-h-11 !w-11 !p-0 self-center"
                ariaLabel={`ยกเลิก ${it.name}`}
                label={<IconClose width={18} height={18} />}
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

      <hr className="rule mx-4" />

      <footer className="px-4 py-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs text-ink-faint">รวม</p>
            <p className="num display whitespace-nowrap text-3xl leading-none">฿{baht(subtotal)}</p>
          </div>
          <button className="btn btn-brand btn-lg" onClick={onPay} disabled={subtotal === 0}>คิดเงิน</button>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <Link className="btn btn-sm" href={href}>
          <IconPlus width={18} height={18} /> เพิ่มรายการ
        </Link>
        <ConfirmButton
          className="btn btn-quiet btn-sm text-chili-deep"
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
        </div>
      </footer>
    </article>
  );
}
