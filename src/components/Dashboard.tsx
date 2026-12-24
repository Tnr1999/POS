import { baht } from "@/lib/money";
import { clock } from "@/lib/time";
import type { Report } from "@/server/reports";
import { SalesChart } from "@/components/report/SalesChart";

const METHOD = { CASH: "เงินสด", PROMPTPAY: "พร้อมเพย์", CARD: "บัตร", SPLIT: "แบ่งจ่าย" } as const;

/** Section card used by the whole dashboard. */
export function Panel({ title, aside, children, className = "" }: { title: string; aside?: React.ReactNode; /** a block above the charts in the main column (shop close: today's bills) */ lead?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card min-w-0 p-4 md:p-5 ${className}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {aside && <span className="text-sm text-ink-faint">{aside}</span>}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/**
 * The summary screen shared by the owner's report and each booth's "สรุปยอดวันนี้":
 * four numbers, the hour-by-hour bars, best sellers, latest bills and how people paid.
 */
export function Dashboard({ r, period, showTable = false, aside, lead, chartAside }: { r: Report; period: string; /** a panel beside the charts on wide screens (booth: the closing count) */ aside?: React.ReactNode; /** a block above the charts in the main column (shop close: the day's bills) */ lead?: React.ReactNode; /** shop report: the recent-bills list also names the table (or takeaway) */ showTable?: boolean; /** a panel beside the daily-sales chart (owner report: sales by person) */ chartAside?: React.ReactNode }) {
  const methodTotal = r.byMethod.reduce((s, m) => s + m.total, 0) || 1;
  const methods = (r.byMethod.some((x) => x.method === "CARD" && x.total > 0) ? ["CASH", "PROMPTPAY", "CARD"] : ["CASH", "PROMPTPAY"]) as ("CASH" | "PROMPTPAY" | "CARD")[]; // no card row of ฿0
  const topMax = Math.max(1, ...r.top.map((t) => t.qty));
  const pairTop = !chartAside && !aside; // with no side column the best sellers sit beside the chart (tablet and up)
  const topPanel = (
    <Panel title="เมนูขายดี" className={pairTop ? "" : "2xl:order-3"}>
              <ol className="divide-y divide-line">
                {r.top.map((t, i) => (
                  <li key={t.name} className="flex items-center gap-3 py-2">
                    <span className="num w-5 shrink-0 text-sm font-semibold text-ink-faint">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block leading-tight">{t.name}</span>
                      <span className="mt-1.5 block h-1 overflow-hidden rounded-sm bg-paper-deep"><span className="block h-full rounded-sm bg-brand" style={{ width: `${(t.qty / topMax) * 100}%` }} /></span>
                    </span>
                    <span className="num text-sm text-ink-soft">{t.qty} ชิ้น</span>
                    <span className="num display w-20 text-right">฿{baht(t.revenue)}</span>
                  </li>
                ))}
              </ol>
            </Panel>
  );
  return (
    <div className="space-y-3 md:space-y-4">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4 md:gap-4" aria-label="ภาพรวม">
        <div className="card min-w-0 p-4 md:p-5">
          <p className="text-sm text-ink-soft">ยอดขายรวม · <span className="num whitespace-nowrap">{period}</span></p>
          <p className="num display mt-1 whitespace-nowrap text-[1.625rem] font-bold leading-tight sm:text-[2rem]">฿{baht(r.total)}</p>
          <p className="num mt-0.5 text-sm text-ink-soft">{r.bills} บิล · {r.itemsSold} ชิ้น</p>
        </div>
        <div className="card min-w-0 p-4 md:p-5">
          <p className="text-sm text-ink-soft">เงินสด</p>
          <p className="num display mt-1 whitespace-nowrap text-2xl font-bold leading-tight md:text-[2rem]">฿{baht(r.byMethod.find((x) => x.method === "CASH")?.total ?? 0)}</p>
          <span className="mt-1 inline-block rounded-md bg-mustard-wash px-2 py-0.5 text-xs font-semibold text-mustard">เงินสด</span>
        </div>
        <div className="card min-w-0 p-4 md:p-5">
          <p className="text-sm text-ink-soft">พร้อมเพย์</p>
          <p className="num display mt-1 whitespace-nowrap text-2xl font-bold leading-tight md:text-[2rem]">฿{baht(r.byMethod.find((x) => x.method === "PROMPTPAY")?.total ?? 0)}</p>
          <span className="mt-1 inline-block rounded-md bg-info-wash px-2 py-0.5 text-xs font-semibold text-info">โอน</span>
        </div>
        <div className="card min-w-0 p-4 md:p-5">
          <p className="text-sm text-ink-soft">ยกเลิก / ส่วนลด</p>
          <p className="num display mt-1 whitespace-nowrap text-2xl font-bold leading-tight md:text-[2rem]">฿{baht(r.discount)}</p>
          <p className="num mt-0.5 text-sm text-ink-soft">ยกเลิก {r.cancelled} บิล{r.service > 0 && <> · ค่าบริการ ฿{baht(r.service)}</>}</p>
        </div>
      </section>

      <div className={aside ? "grid items-start gap-3 md:gap-4 lg:grid-cols-[minmax(0,1fr)_21.25rem] xl:grid-cols-[minmax(0,1fr)_25rem]" : undefined}>
        <div className="min-w-0 space-y-3 md:space-y-4">
          {lead}
      {r.bills === 0 ? (
        <p className="card border-dashed px-4 py-10 text-center text-ink-faint">ไม่มีบิลที่ชำระในช่วงนี้</p>
      ) : (
        <div className={`grid gap-3 md:gap-4 ${aside ? "xl:grid-cols-2 2xl:grid-cols-[2fr_1fr]" : "lg:grid-cols-2 2xl:grid-cols-[2fr_1fr]"}`}>
          {chartAside ? (
            <div className="grid items-start gap-3 md:gap-4 lg:col-span-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
              <Panel title={r.singleDay ? "ยอดขายรายชั่วโมง" : "ยอดขายรายวัน"}>
                <SalesChart series={r.series} hourly={r.singleDay} from={r.from} to={r.to} />
              </Panel>
              {chartAside}
            </div>
          ) : pairTop ? (
            <div className="grid items-start gap-3 md:gap-4 lg:col-span-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
              <Panel title={r.singleDay ? "ยอดขายรายชั่วโมง" : "ยอดขายรายวัน"}>
                <SalesChart series={r.series} hourly={r.singleDay} from={r.from} to={r.to} />
              </Panel>
              {topPanel}
            </div>
          ) : (
          <Panel title={r.singleDay ? "ยอดขายรายชั่วโมง" : "ยอดขายรายวัน"} className={`${aside ? "xl:col-span-2" : "lg:col-span-2"} 2xl:order-1 2xl:col-span-1`}>
            <SalesChart series={r.series} hourly={r.singleDay} from={r.from} to={r.to} />
          </Panel>
          )}

            {!pairTop && topPanel}

            <Panel title="ช่องทางชำระเงิน" className="2xl:order-2">
              <div className="mb-3 flex h-2.5 overflow-hidden rounded-full bg-paper-deep" aria-hidden="true">
                {methods.map((k, i) => <span key={k} className={i === 0 ? "bg-ink" : i === 1 ? "bg-brand" : "bg-line-strong"} style={{ width: `${((r.byMethod.find((x) => x.method === k)?.total ?? 0) / methodTotal) * 100}%` }} />)}
              </div>
              <ul className="num space-y-3">
                {methods.map((k) => {
                  // always show all three so the layout is the same every day; 0 when nobody paid that way
                  const found = r.byMethod.find((x) => x.method === k);
                  const m = { method: k, count: found?.count ?? 0, total: found?.total ?? 0 };
                  const pct = Math.round((m.total / methodTotal) * 100);
                  return (
                    <li key={m.method}>
                      <div className="flex items-baseline justify-between">
                        <span><i className={`mr-1.5 inline-block h-2.5 w-2.5 rounded-sm ${k === "CASH" ? "bg-ink" : k === "PROMPTPAY" ? "bg-brand" : "bg-line-strong"}`} aria-hidden="true" />{METHOD[m.method!]} <span className="text-sm text-ink-faint">· {m.count} บิล</span></span>
                        <span className="display">฿{baht(m.total)} <span className="text-sm text-ink-faint">{pct}%</span></span>
                      </div>
                      <div className="mt-1.5 h-1 overflow-hidden rounded-sm bg-paper-deep" role="img" aria-label={`${METHOD[m.method!]} ${pct}%`}>
                        <div className="h-full rounded-sm bg-ink-soft" style={{ width: `${pct}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
              {r.splitBills > 0 && <p className="mt-3 text-sm text-ink-faint">บิลที่แบ่งจ่ายหลายวิธี {r.splitBills} บิล · ยอดเงินแยกอยู่ในแต่ละช่องทางด้านบนแล้ว ไม่ได้นับเป็นบิลของช่องทางใดช่องทางหนึ่ง</p>}
            </Panel>

          <Panel title="บิลล่าสุด" className={`${aside ? "xl:col-span-2" : "lg:col-span-2"} 2xl:order-4 2xl:col-span-1`}>
            <table className="num w-full text-left">
              <thead className="text-sm text-ink-faint">
                <tr><th className="pb-2 font-bold">บิล</th>{showTable && <th className="pb-2 font-bold">โต๊ะ</th>}<th className="pb-2 font-bold">เวลา</th><th className="pb-2 font-bold">ชำระ</th><th className="pb-2 text-right font-bold">ยอด</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {r.recent.map((b) => (
                  <tr key={b.id}>
                    <td className="display whitespace-nowrap py-2">{b.label}</td>
                    {showTable && <td className="py-2 text-ink-soft">{b.table ?? "กลับบ้าน"}</td>}
                    <td className="py-2 text-ink-soft">{clock(b.paidAt)}</td>
                    <td className="py-2 text-ink-soft">{b.method ? METHOD[b.method] : ""}</td>
                    <td className="display py-2 text-right">฿{baht(b.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      )}
        </div>
        {aside && <div className="order-first min-w-0 lg:order-none">{aside}</div>}
      </div>
    </div>
  );
}
