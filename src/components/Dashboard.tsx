import { baht } from "@/lib/money";
import { clock } from "@/lib/time";
import type { Report } from "@/server/reports";
import { SalesChart } from "@/components/report/SalesChart";

const METHOD = { CASH: "เงินสด", PROMPTPAY: "พร้อมเพย์", CARD: "บัตร", SPLIT: "แบ่งจ่าย" } as const;

/** Section card used by the whole dashboard. */
export function Panel({ title, aside, children, className = "" }: { title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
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
export function Dashboard({ r, period, showTable = false }: { r: Report; period: string; /** shop report: the recent-bills list also names the table (or takeaway) */ showTable?: boolean }) {
  const methodTotal = r.byMethod.reduce((s, m) => s + m.total, 0) || 1;
  const topMax = Math.max(1, ...r.top.map((t) => t.qty));
  return (
    <div className="space-y-3 md:space-y-4">
      <section className="card p-4 md:p-5 lg:grid lg:grid-cols-4 lg:items-center lg:p-0" aria-label="ภาพรวม">
        <div className="lg:p-5">
          <p className="text-sm font-medium text-ink-faint">ยอดขายรวม · <span className="num">{period}</span></p>
          <p className="num display mt-1 text-[2rem] font-bold leading-tight md:text-5xl lg:text-[2.25rem]">฿{baht(r.total)}</p>
        </div>
        <dl className="num mt-4 grid grid-cols-2 border-t border-line pt-3 lg:contents">
          {([["บิลที่จ่ายแล้ว", String(r.bills), ""], ["ชิ้นที่ขาย", String(r.itemsSold), ""], ["ส่วนลดที่ให้", `฿${baht(r.discount)}`, r.service > 0 ? `ค่าบริการ ฿${baht(r.service)}` : ""]] as const).map(([k, v, sub], i) => (
            <div key={k} className={`${i === 0 ? "pr-3" : i === 1 ? "border-l border-line px-3" : "col-span-2 mt-3 border-t border-line pt-3 lg:col-span-1 lg:mt-0"} lg:self-stretch lg:border-l lg:border-t-0 lg:border-line lg:p-5 lg:m-0`}>
              <dt className="whitespace-nowrap text-sm text-ink-faint">{k}</dt>
              <dd className="display mt-0.5 whitespace-nowrap text-xl font-semibold md:text-2xl">{v}</dd>
              {sub && <dd className="text-xs font-normal text-ink-faint">{sub}</dd>}
            </div>
          ))}
        </dl>
      </section>

      {r.bills === 0 ? (
        <p className="card border-dashed px-4 py-10 text-center text-ink-faint">ไม่มีบิลที่ชำระในช่วงนี้</p>
      ) : (
        <div className="grid gap-3 md:gap-4 lg:grid-cols-2 2xl:grid-cols-[2fr_1fr]">
          <Panel title={r.singleDay ? "ยอดขายรายชั่วโมง" : "ยอดขายรายวัน"} className="lg:col-span-2 2xl:order-1 2xl:col-span-1">
            <SalesChart series={r.series} hourly={r.singleDay} from={r.from} to={r.to} />
          </Panel>

            <Panel title="เมนูขายดี" className="2xl:order-3">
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

            <Panel title="ช่องทางชำระเงิน" className="2xl:order-2">
              <div className="mb-3 flex h-2.5 overflow-hidden rounded-full bg-paper-deep" aria-hidden="true">
                {(["CASH", "PROMPTPAY", "CARD"] as const).map((k, i) => <span key={k} className={i === 0 ? "bg-ink" : i === 1 ? "bg-brand" : "bg-line-strong"} style={{ width: `${((r.byMethod.find((x) => x.method === k)?.total ?? 0) / methodTotal) * 100}%` }} />)}
              </div>
              <ul className="num space-y-3">
                {(["CASH", "PROMPTPAY", "CARD"] as const).map((k) => {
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

          <Panel title="บิลล่าสุด" className="lg:col-span-2 2xl:order-4 2xl:col-span-1">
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
  );
}
