import type { Metadata } from "next";
import Link from "next/link";
import { baht } from "@/lib/money";
import { listBooths } from "@/server/catalog";
import { boothStyle } from "@/lib/boothColor";
import { addDays, salesReport, todayInShop } from "@/server/reports";
import { requireRole } from "@/server/session";
import { Dashboard, Panel } from "@/components/Dashboard";
import { CashCount } from "./CashCount";

export const metadata: Metadata = { title: "รายงานยอดขาย" };
export const dynamic = "force-dynamic";

const ymd = /^\d{4}-\d{2}-\d{2}$/;

function resolve(sp: { range?: string; from?: string; to?: string }, today: string): { from: string; to: string; key: string } {
  if (ymd.test(sp.from ?? "") && ymd.test(sp.to ?? "")) {
    let [from, to] = [sp.from!, sp.to!];
    if (from > to) [from, to] = [to, from];
    if (from < addDays(to, -365)) from = addDays(to, -365);
    return { from, to, key: "custom" };
  }
  switch (sp.range) {
    case "yesterday": return { from: addDays(today, -1), to: addDays(today, -1), key: "yesterday" };
    case "7": return { from: addDays(today, -6), to: today, key: "7" };
    case "30": return { from: addDays(today, -29), to: today, key: "30" };
    case "month": return { from: today.slice(0, 8) + "01", to: today, key: "month" };
    default: return { from: today, to: today, key: "today" };
  }
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string; booth?: string }> }) {
  await requireRole("OWNER");
  const today = todayInShop();
  const sp = await searchParams;
  const { from, to, key } = resolve(sp, today);
  const booths = await listBooths();
  const boothId = booths.some((b) => b.id === sp.booth) ? sp.booth : undefined;
  const r = await salesReport(from, to, boothId);
  const boothName = new Map(booths.map((b) => [b.id as string | null, b.name]));
  // Keeps the chosen period when switching booth, and the booth when switching period.
  const href = (over: { range?: string; booth?: string | null }) => {
    const q = new URLSearchParams();
    if (key === "custom") { q.set("from", from); q.set("to", to); } else q.set("range", over.range ?? key);
    if (over.range && key === "custom") { q.delete("from"); q.delete("to"); q.set("range", over.range); }
    const b = over.booth === undefined ? boothId : over.booth;
    if (b) q.set("booth", b);
    return `/reports?${q}`;
  };
  const period = from === to ? from : `${from} ถึง ${to}`;
  const chips = [["today", "วันนี้"], ["yesterday", "เมื่อวาน"], ["7", "7 วัน"], ["30", "30 วัน"], ["month", "เดือนนี้"]] as const;
  const chipCls = () => "chip shrink-0";

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 md:px-6" style={boothId ? boothStyle(booths.find((b) => b.id === boothId)?.prefix) : undefined}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl md:text-3xl">สรุปยอดขาย</h1>
          <p className="num text-sm text-ink-faint">{boothId ? boothName.get(boothId) : "ทุกบูธ"} · {period}</p>
        </div>
        <a className="btn btn-sm" href={`/api/reports/csv?from=${from}&to=${to}${boothId ? `&booth=${boothId}` : ""}`}>ดาวน์โหลด CSV</a>
      </div>

      <nav className="mt-4 flex gap-1.5 overflow-x-auto pb-1" aria-label="ช่วงเวลา">
        {chips.map(([k, label]) => (
          <Link key={k} href={href({ range: k })} aria-pressed={key === k} className={chipCls()}>{label}</Link>
        ))}
      </nav>
      {booths.length > 0 && (
        <nav className="mt-2 flex gap-1.5 overflow-x-auto pb-1" aria-label="บูธ">
          <Link href={href({ booth: null })} aria-pressed={!boothId} className={chipCls()}>ทุกบูธ</Link>
          {booths.map((b) => (
            <Link key={b.id} href={href({ booth: b.id })} aria-pressed={boothId === b.id} className={chipCls()}>{b.name}</Link>
          ))}
        </nav>
      )}
      <form className="mt-2 flex flex-wrap items-end gap-2" action="/reports">
        {boothId && <input type="hidden" name="booth" value={boothId} />}
        <div><label className="label" htmlFor="from">ตั้งแต่</label><input id="from" name="from" type="date" className="field !min-h-10" defaultValue={from} max={today} /></div>
        <div><label className="label" htmlFor="to">ถึง</label><input id="to" name="to" type="date" className="field !min-h-10" defaultValue={to} max={today} /></div>
        <button className="btn btn-sm">ดู</button>
      </form>

      <div className="mt-5 space-y-3 md:space-y-4">
        <Dashboard r={r} period={period} />

        {(r.discount > 0 || r.service > 0 || r.vat > 0) && (
          <Panel title="ส่วนลดและภาษี">
            <dl className="num grid max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-0.5 text-ink-soft">
              {r.discount > 0 && <><dt>ส่วนลดที่ให้</dt><dd className="text-right">฿{baht(r.discount)}</dd></>}
              {r.service > 0 && <><dt>ค่าบริการ</dt><dd className="text-right">฿{baht(r.service)}</dd></>}
              {r.vat > 0 && <><dt>VAT</dt><dd className="text-right">฿{baht(r.vat)}</dd></>}
            </dl>
          </Panel>
        )}

        {r.bills > 0 && !boothId && r.byBooth.some((b) => b.boothId) && (
          <Panel title="แยกตามบูธ">
            <ul className="num divide-y divide-line">
              {r.byBooth.map((b) => (
                <li key={b.boothId ?? "none"} className="flex items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1">{b.boothId ? boothName.get(b.boothId) ?? "บูธที่ลบแล้ว" : "นอกบูธ (โต๊ะ/กลับบ้าน)"} <span className="text-ink-faint">· {b.bills} บิล</span></span>
                  <span className="text-sm text-ink-faint">สด ฿{baht(b.cash)}</span>
                  <span className="display w-24 text-right">฿{baht(b.total)}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        {r.bills > 0 && r.singleDay && (
          <Panel title="นับเงินสดปิดบูธ">
            <p className="mb-2 text-sm text-ink-soft">เทียบเงินในลิ้นชักกับยอดเงินสดที่ระบบบันทึก (ไม่รวมโอนและบัตร){!boothId && r.byBooth.length > 1 ? " เลือกบูธด้านบนเพื่อนับทีละบูธ" : ""}</p>
            <CashCount cashSales={r.byMethod.find((m) => m.method === "CASH")?.total ?? 0} />
          </Panel>
        )}
      </div>
    </main>
  );
}
