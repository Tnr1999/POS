import type { Metadata } from "next";
import Link from "next/link";
import { baht } from "@/lib/money";
import { listBooths } from "@/server/catalog";
import { addDays, salesReport, todayInShop } from "@/server/reports";
import { requireRole } from "@/server/session";
import { CashCount } from "./CashCount";
import { SalesChart } from "./SalesChart";

export const metadata: Metadata = { title: "รายงานยอดขาย" };
export const dynamic = "force-dynamic";

const ymd = /^\d{4}-\d{2}-\d{2}$/;
const METHOD = { CASH: "เงินสด", PROMPTPAY: "พร้อมเพย์", CARD: "บัตร" } as const;
const METHOD_FILL = { CASH: "var(--color-ink)", PROMPTPAY: "var(--color-chili)", CARD: "var(--color-mustard)" } as const;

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
  const methodTotal = r.byMethod.reduce((s, m) => s + m.total, 0) || 1;
  const topMax = Math.max(1, ...r.top.map((t) => t.qty));

  const chips = [["today", "วันนี้"], ["yesterday", "เมื่อวาน"], ["7", "7 วัน"], ["30", "30 วัน"], ["month", "เดือนนี้"]] as const;

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 md:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl md:text-3xl">รายงานยอดขาย</h1>
        <a className="btn btn-sm" href={`/api/reports/csv?from=${from}&to=${to}${boothId ? `&booth=${boothId}` : ""}`}>ดาวน์โหลด CSV</a>
      </div>

      <nav className="mt-4 flex gap-1.5 overflow-x-auto pb-1" aria-label="ช่วงเวลา">
        {chips.map(([k, label]) => (
          <Link key={k} href={href({ range: k })} aria-current={key === k ? "page" : undefined} className={`btn btn-sm shrink-0 ${key === k ? "btn-ink" : ""}`}>{label}</Link>
        ))}
      </nav>
      {booths.length > 0 && (
        <nav className="mt-2 flex gap-1.5 overflow-x-auto pb-1" aria-label="บูธ">
          <Link href={href({ booth: null })} aria-current={!boothId ? "page" : undefined} className={`btn btn-sm shrink-0 ${!boothId ? "btn-ink" : ""}`}>ทุกบูธ</Link>
          {booths.map((b) => (
            <Link key={b.id} href={href({ booth: b.id })} aria-current={boothId === b.id ? "page" : undefined} className={`btn btn-sm shrink-0 ${boothId === b.id ? "btn-ink" : ""}`}>{b.name}</Link>
          ))}
        </nav>
      )}
      <form className="mt-2 flex flex-wrap items-end gap-2" action="/reports">
        {boothId && <input type="hidden" name="booth" value={boothId} />}
        <div><label className="label" htmlFor="from">ตั้งแต่</label><input id="from" name="from" type="date" className="field !min-h-10" defaultValue={from} max={today} /></div>
        <div><label className="label" htmlFor="to">ถึง</label><input id="to" name="to" type="date" className="field !min-h-10" defaultValue={to} max={today} /></div>
        <button className="btn btn-sm">ดู</button>
      </form>

      <section className="mt-8" aria-label="สรุปยอดขาย">
        <p className="text-sm font-bold text-ink-faint">ยอดขายรวม {from === to ? from : `${from} ถึง ${to}`}</p>
        <p className="num display mt-1 text-6xl leading-none">฿{baht(r.total)}</p>
        <p className="num mt-3 text-ink-soft">{r.bills} บิล{r.bills > 0 && <> · เฉลี่ย ฿{baht(r.average)} ต่อบิล</>}</p>
        {(r.discount > 0 || r.service > 0 || r.vat > 0) && (
          <dl className="num mt-4 grid max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-0.5 border-t border-dashed border-line pt-3 text-sm text-ink-soft">
            {r.discount > 0 && <><dt>ส่วนลดที่ให้</dt><dd className="text-right">฿{baht(r.discount)}</dd></>}
            {r.service > 0 && <><dt>ค่าบริการ</dt><dd className="text-right">฿{baht(r.service)}</dd></>}
            {r.vat > 0 && <><dt>VAT</dt><dd className="text-right">฿{baht(r.vat)}</dd></>}
          </dl>
        )}
      </section>

      {r.bills === 0 ? (
        <p className="mt-10 rounded-md border-[1.5px] border-dashed border-line px-4 py-10 text-center text-ink-faint">ไม่มีบิลที่ชำระในช่วงนี้</p>
      ) : (
        <>
          {!boothId && r.byBooth.some((b) => b.boothId) && (
            <section className="mt-10">
              <h2 className="text-xl">แยกตามบูธ</h2>
              <ul className="num mt-3 divide-y divide-line border-y border-line">
                {r.byBooth.map((b) => (
                  <li key={b.boothId ?? "none"} className="flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1">{b.boothId ? boothName.get(b.boothId) ?? "บูธที่ลบแล้ว" : "นอกบูธ (โต๊ะ/กลับบ้าน)"} <span className="text-ink-faint">· {b.bills} บิล</span></span>
                    <span className="text-sm text-ink-faint">สด ฿{baht(b.cash)}</span>
                    <span className="display w-24 text-right">฿{baht(b.total)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {r.singleDay && (
            <section className="mt-10">
              <h2 className="text-xl">นับเงินสดปิดบูธ</h2>
              <p className="mt-1 text-sm text-ink-soft">เทียบเงินในลิ้นชักกับยอดเงินสดที่ระบบบันทึก (ไม่รวมโอนและบัตร){!boothId && r.byBooth.length > 1 ? " เลือกบูธด้านบนเพื่อนับทีละบูธ" : ""}</p>
              <CashCount cashSales={r.byMethod.find((m) => m.method === "CASH")?.total ?? 0} />
            </section>
          )}

          <section className="mt-10">
            <h2 className="text-xl">{r.singleDay ? "ยอดขายรายชั่วโมง" : "ยอดขายรายวัน"}</h2>
            <SalesChart series={r.series} hourly={r.singleDay} from={from} to={to} />
          </section>

          <section className="mt-10">
            <h2 className="text-xl">รับเงินทางไหน</h2>
            <div className="mt-3 flex h-4 overflow-hidden rounded-sm border border-ink" role="img" aria-label={r.byMethod.map((m) => `${METHOD[m.method!]} ${Math.round((m.total / methodTotal) * 100)}%`).join(" ")}>
              {r.byMethod.map((m) => <span key={m.method} style={{ width: `${(m.total / methodTotal) * 100}%`, background: METHOD_FILL[m.method!] }} />)}
            </div>
            <ul className="num mt-3 space-y-1">
              {r.byMethod.map((m) => (
                <li key={m.method} className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-sm" style={{ background: METHOD_FILL[m.method!] }} aria-hidden="true" />
                  <span className="flex-1">{METHOD[m.method!]} <span className="text-ink-faint">· {m.count} บิล</span></span>
                  <span className="display">฿{baht(m.total)}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="mt-10">
            <h2 className="text-xl">เมนูขายดี</h2>
            <ol className="mt-3 divide-y divide-line border-y border-line">
              {r.top.map((t, i) => (
                <li key={t.name} className="relative flex items-center gap-3 py-2.5">
                  <span aria-hidden="true" className="absolute inset-y-1 left-0 -z-0 rounded-sm bg-mustard-wash" style={{ width: `${(t.qty / topMax) * 100}%` }} />
                  <span className="num display relative w-6 text-ink-faint">{i + 1}</span>
                  <span className="relative min-w-0 flex-1">{t.name}</span>
                  <span className="num relative text-ink-soft">{t.qty} จาน</span>
                  <span className="num display relative w-24 text-right">฿{baht(t.revenue)}</span>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </main>
  );
}
