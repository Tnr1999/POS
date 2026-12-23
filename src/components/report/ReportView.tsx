import Link from "next/link";
import { shortDay } from "@/lib/time";
import { baht } from "@/lib/money";
import { listBooths } from "@/server/catalog";
import { boothColor, boothStyle } from "@/lib/boothColor";
import { PageHeader } from "@/components/PageHeader";
import { addDays, salesReport, todayInShop } from "@/server/reports";
import { Dashboard, Panel } from "@/components/Dashboard";
import { AutoRefresh } from "@/components/AutoRefresh";
import { reportVersion } from "@/server/reportVersion";
import { DatePick } from "./DatePick";
import { BoothSelect } from "./BoothSelect";
import { DiffText } from "@/components/CashClose";
import { closesBetween, shopClosesBetween } from "@/server/closing";
import { auditBetween, salesByPerson } from "@/server/audit";
import { dateTime } from "@/lib/time";
import type { ReportArea } from "@/server/reports";
import { Badge, PageContainer } from "@/components/ui";

const AUDIT_LABEL: Record<string, string> = { VOID: "ยกเลิกบิล", REFUND: "คืนเงิน", CANCEL_ORDER: "ยกเลิกออเดอร์", CANCEL_ITEM: "ยกเลิกรายการ", DISCOUNT: "ให้ส่วนลด", OFFLINE_OVERSELL: "ขายเกินสต็อกตอนออฟไลน์", OFFLINE_REPRICED: "บันทึกบิลออฟไลน์ตามราคาที่เก็บ", OFFLINE_DUP_TICKET: "เลขใบซ้ำ (ออฟไลน์)", OFFLINE_OTHER_DEVICE: "ขายจากเครื่องที่ถูกออกจากระบบ (ออฟไลน์)" };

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

export type ReportParams = { range?: string; from?: string; to?: string; booth?: string };

/** The sales report for one area. Shop = tables and takeaway; event = every booth, or one booth. */
export async function ReportView({ area, searchParams }: { area: ReportArea; searchParams: ReportParams }) {
  const today = todayInShop();
  const sp = searchParams;
  const { from, to, key } = resolve(sp, today);
  const booths = area === "event" ? await listBooths() : [];
  const boothId = booths.some((b) => b.id === sp.booth) ? sp.booth : undefined;
  // Read the version BEFORE the data: a change landing in between is then caught by the next check instead of being missed.
  const v = to >= today ? await reportVersion(area, boothId) : null;
  const [r, closes, people, audit, shopCloses] = await Promise.all([
    salesReport(from, to, boothId, area),
    area === "event" ? closesBetween(from, to, boothId) : Promise.resolve([]),
    area === "event" ? salesByPerson(from, to, boothId) : Promise.resolve([]),
    auditBetween(from, to, boothId, area),
    area === "shop" ? shopClosesBetween(from, to) : Promise.resolve([]),
  ]);
  // per booth and day, the most recent count is the one that counts; older ones are shown faded
  const latestClose = new Map<string, string>();
  for (const c of [...closes].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt))) latestClose.set(`${c.boothId}|${c.day}`, c.id);
  const latestShop = new Map<string, string>();
  for (const c of [...shopCloses].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt))) latestShop.set(c.day, c.id);
  const boothName = new Map(booths.map((b) => [b.id as string | null, b.name]));
  const base = `/${area}/reports`;
  // Keeps the chosen period when switching booth, and the booth when switching period.
  const href = (over: { range?: string; booth?: string | null }) => {
    const q = new URLSearchParams();
    if (key === "custom" && !over.range) { q.set("from", from); q.set("to", to); } else q.set("range", over.range ?? key);
    const b = over.booth === undefined ? boothId : over.booth;
    if (b) q.set("booth", b);
    return `${base}?${q}`;
  };
  const period = from === to ? shortDay(from) : `${shortDay(from)} – ${shortDay(to)}`;
  const chips = [["today", "วันนี้"], ["yesterday", "เมื่อวาน"], ["7", "7 วัน"], ["30", "30 วัน"], ["month", "เดือนนี้"]] as const;
  const scope = area === "shop" ? "ร้านอาหาร" : boothId ? boothName.get(boothId) : "ทุกบูธ";

  return (
    <PageContainer width="report" style={boothId ? boothStyle(booths.find((b) => b.id === boothId)?.prefix) : undefined}>
      {/* only a period that includes today can change */}
      {v && <AutoRefresh v={v} url={area === "shop" ? "/api/live/report/shop" : `/api/live/report/event${boothId ? `?booth=${boothId}` : ""}`} />}
      <PageHeader
        quiet
        title={area === "shop" ? "รายงานร้าน" : "รายงานบูธ"}
        hint={<span className="num">{scope} · {period}</span>}
      />

      <div className="flex flex-wrap items-center gap-2.5">
        <nav className="hscroll flex max-w-full gap-1 overflow-x-auto rounded-[14px] bg-paper-deep p-1" aria-label="ช่วงเวลา">
          {chips.map(([k, label]) => (
            <Link key={k} href={href({ range: k })} aria-pressed={key === k} className={`inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-[10px] px-3.5 text-[0.9375rem] ${key === k ? "bg-slip font-bold shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)]" : "font-medium text-ink-soft"}`}>{label}</Link>
          ))}
        </nav>
        <DatePick action={base} booth={boothId} from={from} to={to} max={today} active={key === "custom"} />
        {booths.length > 0 && <BoothSelect value={boothId ?? ""} options={[{ value: "", label: "ทุกบูธ" }, ...booths.map((b) => ({ value: b.id, label: b.name }))]} hrefs={Object.fromEntries([["", href({ booth: null })], ...booths.map((b) => [b.id, href({ booth: b.id })])])} />}
      </div>

      <div className="mt-5 space-y-3 md:space-y-4">
        <Dashboard r={r} period={period} showTable={area === "shop"} chartAside={area === "event" && people.some((p) => p.name) ? (
          <Panel title="ยอดขายตามพนักงาน">
            <table className="num w-full text-left">
              <thead className="text-sm text-ink-faint"><tr><th className="border-b border-edge pb-2 font-medium">พนักงาน</th><th className="border-b border-edge pb-2 text-right font-medium">บิล</th><th className="border-b border-edge pb-2 text-right font-medium">ยอด</th></tr></thead>
              <tbody className="divide-y divide-line">
                {people.map((p) => (
                  <tr key={p.name ?? "none"}><td className="py-2.5">{p.name ?? <span className="text-ink-faint">ไม่ระบุ (ก่อนเปิดใช้ PIN)</span>}</td><td className="py-2.5 text-right">{p.bills}</td><td className="display py-2.5 text-right">฿{baht(p.total)}</td></tr>
                ))}
              </tbody>
            </table>
          </Panel>
        ) : undefined} />

        {(r.discount > 0 || r.service > 0) && (
          <Panel title="ส่วนลดและค่าบริการ">
            <dl className="num grid max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-0.5 text-ink-soft">
              {r.discount > 0 && <><dt>ส่วนลดที่ให้</dt><dd className="text-right">฿{baht(r.discount)}</dd></>}
              {r.service > 0 && <><dt>ค่าบริการ</dt><dd className="text-right">฿{baht(r.service)}</dd></>}
            </dl>
          </Panel>
        )}

        {r.bills > 0 && area === "event" && !boothId && r.byBooth.length > 1 && (
          <Panel title="แยกตามบูธ" aside="แต่ละบูธคิดยอดของตัวเอง">
            <div className="mb-3 flex h-2.5 overflow-hidden rounded-full bg-paper-deep" aria-hidden="true">
              {r.byBooth.map((b) => <span key={b.boothId ?? "none"} style={{ width: `${(b.total / (r.total || 1)) * 100}%`, background: boothColor(booths.find((x) => x.id === b.boothId)?.prefix ?? "") }} />)}
            </div>
            <ul className="num divide-y divide-line">
              {r.byBooth.map((b) => (
                <li key={b.boothId ?? "none"} className="flex items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1">{b.boothId ? boothName.get(b.boothId) ?? "บูธที่ลบแล้ว" : "นอกบูธ"} <span className="text-ink-faint">· {b.bills} บิล</span></span>
                  <span className="text-sm text-ink-faint">สด ฿{baht(b.cash)}</span>
                  <span className="display w-24 text-right">฿{baht(b.total)}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        <Panel title="ประวัติยกเลิก ส่วนลด และรายการออฟไลน์ที่ต้องตรวจ">
          {audit.length === 0 ? (
            <p className="text-ink-faint">ไม่มีรายการที่ต้องตรวจในช่วงนี้</p>
          ) : (
            <ul className="num divide-y divide-line">
              {audit.map((a) => (
                <li key={a.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 py-2">
                  <span className="min-w-0 flex-1">
                    <b className="font-semibold">{AUDIT_LABEL[a.action] ?? a.action}</b> · {a.label}{a.amount != null ? ` · ฿${baht(a.amount)}` : ""}
                    <span className="block text-sm text-ink-faint">{a.boothId ? `${boothName.get(a.boothId) ?? "บูธที่ลบแล้ว"} · ` : ""}{dateTime(a.at)}</span>
                  </span>
                  <span className="text-sm text-ink-soft max-sm:basis-full">{a.staffName ? `โดย ${a.staffName}` : "ไม่ระบุผู้ทำ"}{a.reason ? ` · ${a.reason}` : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {area === "event" && (
          <Panel title="ประวัติปิดบูธ (นับเงินสด)">
            {closes.length === 0 ? (
              <p className="text-ink-faint">ยังไม่มีใครบันทึกปิดบูธในช่วงนี้ พนักงานบันทึกได้ที่หน้า “สรุปยอดวันนี้” ของบูธ</p>
            ) : (
              <div className="overflow-x-auto">
              <table className="num w-full min-w-[34rem] text-left">
                <thead className="text-sm text-ink-faint"><tr><th className="border-b border-edge pb-2 font-medium">เวลา</th><th className="border-b border-edge pb-2 font-medium">บูธ · คนนับ</th><th className="border-b border-edge pb-2 text-right font-medium">ควรมี</th><th className="border-b border-edge pb-2 text-right font-medium">นับได้</th><th className="border-b border-edge pb-2 text-right font-medium">ผล</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {closes.map((c) => {
                    const latest = latestClose.get(`${c.boothId}|${c.day}`) === c.id;
                    return (
                      <tr key={c.id} className={latest ? "" : "opacity-60"}>
                        <td className="whitespace-nowrap py-3">{dateTime(c.createdAt)}{latest && <Badge tone="ok" className="ml-2">ล่าสุด</Badge>}</td>
                        <td className="py-3">{boothName.get(c.boothId) ?? "บูธที่ลบแล้ว"}<span className="text-ink-faint"> · {c.staffName ?? "ไม่ระบุ"}</span></td>
                        <td className="whitespace-nowrap py-3 text-right">฿{baht(c.expected)}</td>
                        <td className="whitespace-nowrap py-3 text-right">฿{baht(c.counted)}</td>
                        <td className="whitespace-nowrap py-3 text-right"><DiffText diff={c.diff} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            )}
          </Panel>
        )}

        {area === "shop" && (
          <Panel title="ประวัติปิดร้าน (นับเงินสด)" aside={<Link href="/shop/close" className="font-semibold text-accent-deep">ปิดร้านวันนี้ →</Link>}>
            {shopCloses.length === 0 ? (
              <p className="text-ink-faint">ยังไม่มีใครบันทึกปิดร้านในช่วงนี้ บันทึกได้ที่หน้า “ปิดร้าน”</p>
            ) : (
              <div className="overflow-x-auto">
              <table className="num w-full min-w-[30rem] text-left">
                <thead className="text-sm text-ink-faint"><tr><th className="border-b border-edge pb-2 font-medium">เวลา</th><th className="border-b border-edge pb-2 font-medium">คนนับ</th><th className="border-b border-edge pb-2 text-right font-medium">ควรมี</th><th className="border-b border-edge pb-2 text-right font-medium">นับได้</th><th className="border-b border-edge pb-2 text-right font-medium">ผล</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {shopCloses.map((c) => {
                    const latest = latestShop.get(c.day) === c.id;
                    return (
                      <tr key={c.id} className={latest ? "" : "opacity-60"}>
                        <td className="whitespace-nowrap py-3">{dateTime(c.createdAt)}{latest && <Badge tone="ok" className="ml-2">ล่าสุด</Badge>}</td>
                        <td className="py-3">{c.staffName ?? <span className="text-ink-faint">ไม่ระบุ</span>}</td>
                        <td className="whitespace-nowrap py-3 text-right">฿{baht(c.expected)}</td>
                        <td className="whitespace-nowrap py-3 text-right">฿{baht(c.counted)}</td>
                        <td className="whitespace-nowrap py-3 text-right"><DiffText diff={c.diff} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            )}
          </Panel>
        )}
      </div>
    </PageContainer>
  );
}
