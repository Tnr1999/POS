"use client";

import { useState } from "react";
import { ActionForm } from "@/components/forms";
import { Sheet } from "@/components/Sheet";
import { Badge, EmptyState } from "@/components/ui";
import { IconBox } from "@/components/icons";
import { LOW_STOCK } from "@/lib/stock";
import { dateTime } from "@/lib/time";
import { stockAction } from "../actions";

type Item = { id: string; name: string; stock: number; active: boolean; booth: string | null };
type Move = { id: string; itemId: string; reason: "SALE" | "RESTORE" | "RESTOCK" | "ADJUST"; delta: number; balance: number; note: string | null; at: string };
type Filter = "all" | "low" | "out";

const REASON = { SALE: "ขาย", RESTORE: "คืนจากการยกเลิก", RESTOCK: "เติมของ", ADJUST: "ปรับตามที่นับ" } as const;
const state = (n: number) => (n <= 0 ? "out" : n <= LOW_STOCK ? "low" : "ok") as "out" | "low" | "ok";
const STATE_BADGE = { out: ["danger", "หมดแล้ว"], low: ["warn", "ใกล้หมด"], ok: ["ok", "ปกติ"] } as const;

/** Stock list with an adjust panel: beside the list on a wide screen, a sheet below that. */
export function StockBoard({ items, moves, isBooth }: { items: Item[]; moves: Move[]; isBooth: boolean }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [booth, setBooth] = useState<string>("all");
  const [sel, setSel] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);

  if (items.length === 0) {
    return <EmptyState icon={<IconBox />} title="ยังไม่มีเมนูที่ตัดสต็อก" hint="เปิด “ตัดสต็อก” ในหน้าเมนูของรายการที่ต้องนับ เช่น เบียร์" />;
  }

  const booths = [...new Set(items.map((i) => i.booth).filter((b): b is string => !!b))];
  const inBooth = items.filter((i) => booth === "all" || i.booth === booth);
  const count = (f: Filter) => inBooth.filter((i) => f === "all" || state(i.stock) === f).length;
  const shown = inBooth.filter((i) => filter === "all" || state(i.stock) === filter);
  const top = Math.max(20, ...items.map((i) => i.stock));
  const cur = items.find((i) => i.id === sel) ?? shown[0] ?? items[0];

  // one panel beside the list (wide screens) and one inside the sheet (below 1200px); only one is ever on screen
  const curMoves = moves.filter((m) => m.itemId === cur.id).slice(0, 8);

  return (
    <>
      <div className="grid gap-6 min-[1200px]:grid-cols-[minmax(0,1fr)_25rem] min-[1200px]:items-start">
        <div>
          <dl className="mb-4 grid grid-cols-3 gap-3">
            {([["ติดตามอยู่", count("all"), ""], [`ใกล้หมด (≤ ${LOW_STOCK})`, count("low"), "text-mustard"], ["หมดแล้ว", count("out"), "text-chili-deep"]] as const).map(([label, n, cls]) => (
              <div key={label} className="card px-4 py-3"><dt className="text-sm text-ink-soft">{label}</dt><dd className={`num display text-3xl ${cls}`}>{n}</dd></div>
            ))}
          </dl>

          {isBooth && booths.length > 1 && (
            <div className="mb-3 flex gap-2 overflow-x-auto" role="group" aria-label="บูธ">
              {["all", ...booths].map((b) => (
                <button key={b} type="button" className="chip shrink-0" aria-pressed={booth === b} onClick={() => setBooth(b)}>{b === "all" ? "ทุกบูธ" : b}</button>
              ))}
            </div>
          )}
          <div className="mb-4 flex gap-2 overflow-x-auto" role="group" aria-label="กรอง">
            {([["all", "ทั้งหมด"], ["low", "ใกล้หมด"], ["out", "หมดแล้ว"]] as const).map(([k, label]) => (
              <button key={k} type="button" className="chip shrink-0" aria-pressed={filter === k} onClick={() => setFilter(k)}>{label} <span className="num">{count(k)}</span></button>
            ))}
          </div>

          <ul className="card divide-y divide-line overflow-hidden">
            {shown.length === 0 && <li className="p-6 text-center text-ink-faint">ไม่มีรายการ</li>}
            {shown.map((i) => {
              const st = state(i.stock);
              const on = i.id === cur.id;
              const pct = Math.min(100, Math.round((i.stock / top) * 100));
              return (
                <li key={i.id}>
                  <button
                    type="button"
                    onClick={() => { setSel(i.id); setSheet(!window.matchMedia("(min-width: 1200px)").matches); }}
                    aria-current={on ? "true" : undefined}
                    className={`grid min-h-[4.25rem] w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-left hover:bg-paper-deep min-[768px]:grid-cols-[minmax(0,1fr)_7.5rem_7rem] ${on ? "bg-brand-wash min-[1200px]:shadow-[inset_3px_0_0_var(--color-brand)]" : ""}`}
                  >
                    <span className="min-w-0">
                      <span className={`block truncate text-lg font-semibold ${i.active ? "" : "text-ink-soft"}`}>{i.name}</span>
                      {i.booth && <span className="block text-sm text-ink-faint">{i.booth}</span>}
                    </span>
                    <span className="hidden min-[768px]:block" role="img" aria-label={`ระดับสต็อก ${pct}%`}>
                      <span className="block h-2 overflow-hidden rounded-full bg-paper-deep"><span className={`block h-full rounded-full ${st === "ok" ? "bg-ok" : "bg-chili"}`} style={{ width: `${pct}%` }} /></span>
                    </span>
                    <span className="flex items-center justify-end gap-2">
                      <span className="num display text-2xl">{i.stock}</span>
                      <Badge tone={STATE_BADGE[st][0]}>{STATE_BADGE[st][1]}</Badge>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="hint mt-3">เมนูที่ยังไม่ตัดสต็อก เปิดได้จากหน้าจัดการเมนู</p>
        </div>

        <aside className="card hidden p-5 min-[1200px]:sticky min-[1200px]:top-4 min-[1200px]:block" aria-label="ปรับสต็อก"><AdjustPanel key={`${cur.id}:${cur.stock}`} item={cur} moves={curMoves} idp="d" /></aside>
      </div>

      <div className="min-[1200px]:hidden">
        <Sheet open={sheet} onClose={() => setSheet(false)} title="ปรับสต็อก">{sheet && <AdjustPanel key={`${cur.id}:${cur.stock}`} item={cur} moves={curMoves} idp="m" />}</Sheet>
      </div>
    </>
  );
}

function AdjustPanel({ item, moves, idp }: { item: Item; moves: Move[]; idp: string }) {
  const [mode, setMode] = useState<"RESTOCK" | "ADJUST">("RESTOCK");
  const [amt, setAmt] = useState(10);
  const delta = mode === "RESTOCK" ? amt : amt - item.stock;
  const after = mode === "RESTOCK" ? item.stock + amt : amt;
  const id = `${idp}-${item.id}`;
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">{item.name}</h2>
        <p className="text-ink-soft">คงเหลือ <b className="num text-ink">{item.stock}</b> ชิ้น</p>
      </div>

      <div className="seg flex" role="tablist" aria-label="วิธีปรับ">
        {([["RESTOCK", "เติมของ", 10], ["ADJUST", "นับใหม่", item.stock]] as const).map(([k, label, start]) => (
          <button key={k} type="button" role="tab" aria-selected={mode === k} className="flex-1 justify-center whitespace-nowrap" onClick={() => { setMode(k); setAmt(start); }}>{label}</button>
        ))}
      </div>

      <ActionForm action={stockAction} className="space-y-4">
        <input type="hidden" name="menuItemId" value={item.id} />
        <input type="hidden" name="mode" value={mode} />
        <div>
          <label htmlFor={`${id}-v`} className="label">{mode === "RESTOCK" ? "จำนวนที่เติมเข้า" : "จำนวนที่นับได้จริง"}</label>
          <div className="flex items-center gap-2">
            <button type="button" className="btn !w-11 shrink-0 !px-0" aria-label="ลด" onClick={() => setAmt((a) => Math.max(0, a - 1))}>−</button>
            <input id={`${id}-v`} name="value" className="field num text-center text-xl" inputMode="numeric" value={amt} onChange={(e) => setAmt(Number(e.target.value.replace(/\D/g, "")) || 0)} required />
            <button type="button" className="btn !w-11 shrink-0 !px-0" aria-label="เพิ่ม" onClick={() => setAmt((a) => a + 1)}>+</button>
          </div>
        </div>
        <div>
          <label htmlFor={`${id}-n`} className="label">หมายเหตุ <span className="font-normal text-ink-faint">ไม่บังคับ</span></label>
          <input id={`${id}-n`} name="note" className="field" maxLength={120} placeholder="เช่น ของเข้าตลาดเช้า / นับสต็อกปิดร้าน" />
        </div>
        <p className="panel px-4 py-3">หลังบันทึก คงเหลือ <b className="num display text-xl">{after}</b> ชิ้น</p>
        <button type="submit" className="btn btn-brand btn-lg w-full" disabled={delta === 0}>{mode === "RESTOCK" ? `เติมของ +${amt}` : `ปรับเป็น ${amt} ชิ้น`}</button>
      </ActionForm>

      <section aria-labelledby={`${id}-h`}>
        <h3 id={`${id}-h`} className="font-semibold">ประวัติล่าสุด</h3>
        <ul className="mt-1 divide-y divide-line text-[.95rem]">
          {moves.length === 0 && <li className="py-3 text-ink-faint">ยังไม่มีความเคลื่อนไหว</li>}
          {moves.map((m) => (
            <li key={m.id} className="flex items-baseline gap-3 py-2.5">
              <span className="min-w-0 flex-1">{REASON[m.reason]}<span className="block text-xs text-ink-faint">{m.note ? `${m.note} · ` : ""}{dateTime(m.at)}</span></span>
              <span className={`num display ${m.delta < 0 ? "text-chili-deep" : "text-ok"}`}>{m.delta > 0 ? "+" : ""}{m.delta}</span>
              <span className="num w-16 text-right text-sm text-ink-faint">เหลือ {m.balance}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
