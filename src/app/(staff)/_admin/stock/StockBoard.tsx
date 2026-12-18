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
  const cur = items.find((i) => i.id === sel) ?? shown[0] ?? items[0];

  // one panel beside the list (wide screens) and one inside the sheet (below 1200px); only one is ever on screen
  const curMoves = moves.filter((m) => m.itemId === cur.id).slice(0, 8);

  return (
    <>
      <div className="grid min-w-0 grid-cols-1 gap-6 min-[1200px]:grid-cols-[minmax(0,1fr)_25rem] min-[1200px]:items-start 2xl:grid-cols-[minmax(0,1fr)_clamp(380px,24vw,420px)]">
        <div className="min-w-0">
          {isBooth && booths.length > 1 && (
            <div className="hscroll mb-3 flex gap-2 overflow-x-auto" role="group" aria-label="บูธ">
              {["all", ...booths].map((b) => (
                <button key={b} type="button" className="chip shrink-0" aria-pressed={booth === b} onClick={() => setBooth(b)}>{b === "all" ? "ทุกบูธ" : b}</button>
              ))}
            </div>
          )}
          <div className="mb-3 grid grid-cols-3 gap-2" role="group" aria-label="กรอง">
            {([["all", "ทั้งหมด", ""], ["low", `ใกล้หมด (≤ ${LOW_STOCK})`, "text-mustard"], ["out", "หมดแล้ว", "text-chili"]] as const).map(([k, label, tone]) => (
              <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`surface !rounded-2xl px-3.5 py-3 text-left ${filter === k ? "ring-2 ring-ink" : ""}`}>
                <span className="block text-[0.8125rem] font-semibold text-ink-soft">{label}</span>
                <span className={`num display block text-[1.625rem] font-semibold leading-tight ${tone}`}>{count(k)}</span>
              </button>
            ))}
          </div>

          <ul className="card divide-y divide-line overflow-hidden">
            {shown.length === 0 && <li className="p-6 text-center text-ink-soft">ไม่มีรายการ</li>}
            {shown.map((i) => {
              const st = state(i.stock);
              const on = i.id === cur.id;
              return (
                <li key={i.id}>
                  <button
                    type="button"
                    onClick={() => { setSel(i.id); setSheet(!window.matchMedia("(min-width: 1200px)").matches); }}
                    aria-current={on ? "true" : undefined}
                    className={`flex min-h-16 w-full items-center gap-3 border-l-4 py-2.5 pl-3 pr-4 text-left hover:bg-paper-deep ${on ? "border-brand bg-paper-deep" : "border-transparent"}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-base font-medium ${i.active ? "" : "text-ink-soft"}`}>{i.name}</span>
                      {i.booth && <span className="block text-sm text-ink-soft">{i.booth}</span>}
                      <span className="mt-1.5 block h-1.5 max-w-[14rem] overflow-hidden rounded-full bg-paper-deep" aria-hidden="true"><i className={`block h-full rounded-full ${st === "out" ? "bg-chili" : st === "low" ? "bg-sun" : "bg-herb"}`} style={{ width: `${Math.min(100, Math.round((Math.max(0, i.stock) / 24) * 100))}%` }} /></span>
                    </span>
                    {st !== "ok" && <Badge tone={STATE_BADGE[st][0]} className="shrink-0">{STATE_BADGE[st][1]}</Badge>}
                    <span className="flex shrink-0 items-baseline gap-1"><span className="sr-only">เหลือ</span><span className={`num display text-2xl ${st === "out" ? "text-chili-deep" : ""}`}>{i.stock}</span></span>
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
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="ทางลัด">
          {(mode === "RESTOCK" ? [6, 12, 24] : [0]).map((v) => (
            <button key={v} type="button" className="chip" onClick={() => setAmt(v)}>{mode === "RESTOCK" ? `+${v}` : "หมดแล้ว (0)"}</button>
          ))}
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
