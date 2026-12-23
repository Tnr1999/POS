"use client";

import { ManageActions } from "@/components/admin/ManageActions";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ItemIcon, CategoryIcon } from "@/components/FoodIcon";
import { MenuImg } from "@/components/MenuImg";
import { distinctIconIds } from "@/lib/foodIcon";
import { IconAll, IconPlus, IconSearch } from "@/components/icons";
import { Sheet } from "@/components/Sheet";
import { Badge, EmptyState, PageContainer } from "@/components/ui";
import { boothColor } from "@/lib/boothColor";
import { baht } from "@/lib/money";
import { isLow } from "@/lib/stock";
import { setItemActiveAction } from "../actions";
import { DeleteItem, ItemForm } from "./MenuForms";
import { CategoryManager } from "./MenuSheets";
import { ReorderSheet, type ReorderGroup } from "./ReorderSheet";

type Station = "KITCHEN" | "BAR";
type Cat = { id: string; name: string; icon?: string | null; station?: Station };
type Booth = { id: string; name: string; prefix: string };
type Item = { id: string; name: string; description: string | null; price: number; imageUrl: string | null; icon?: string | null; active: boolean; trackStock: boolean; stock: number; categoryId: string | null; station?: Station | null; boothId: string | null; options?: unknown };

/** Two panes (list | form) when the page body is at least this wide in rem, a bottom sheet below it. rem, not px: with larger text the panes would be too cramped at the same pixel width. */
const TWO_PANE_REM = 52;
function useWide(ref: React.RefObject<HTMLElement | null>) {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWide(el.clientWidth >= TWO_PANE_REM * parseFloat(getComputedStyle(document.documentElement).fontSize));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return wide;
}

/** Menu admin for one area. List with search and filter pills; editing is a side pane on wide screens, a sheet otherwise. */
export function MenuManager({ area, items, categories, booths, canUpload = false }: { area: "shop" | "event"; items: Item[]; categories: Cat[]; booths: Booth[]; canUpload?: boolean }) {
  const paneBox = useRef<HTMLDivElement>(null);
  const wide = useWide(paneBox);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [sel, setSel] = useState<string | null>(null); // item id, "new", or null
  const [sorting, setSorting] = useState(false);
  const [flips, setFlips] = useState<Record<string, boolean>>({}); // optimistic on/off-sale while the save is in flight
  const [, startFlip] = useTransition();
  const router = useRouter();
  const isOn = (i: Item) => flips[i.id] ?? i.active;
  const flip = (i: Item) => {
    const to = !isOn(i);
    setFlips((f) => ({ ...f, [i.id]: to }));
    startFlip(async () => {
      const r = await setItemActiveAction(i.id, to);
      if (!r.ok) setFlips((f) => ({ ...f, [i.id]: !to }));
      else router.refresh();
    });
  };
  const catOf = (id: string | null) => categories.find((c) => c.id === id);
  const boothOf = (id: string | null) => booths.find((b) => b.id === id);

  const iconed = distinctIconIds(categories);
  const pills: { id: string; label: string; n: number; lead: React.ReactNode }[] = area === "shop"
    ? [
        { id: "all", label: "ทั้งหมด", n: items.length, lead: <IconAll width={18} height={18} /> },
        ...categories.map((c) => ({ id: c.id, label: c.name, n: items.filter((i) => i.categoryId === c.id).length, lead: iconed.has(c.id) ? <CategoryIcon name={c.name} station={c.station} icon={c.icon} width={18} height={18} /> : null })),
        ...(items.some((i) => !i.categoryId) ? [{ id: "none", label: "ไม่มีหมวด", n: items.filter((i) => !i.categoryId).length, lead: <IconAll width={18} height={18} /> }] : []),
      ]
    : [
        { id: "all", label: "ทั้งหมด", n: items.length, lead: <IconAll width={18} height={18} /> },
        ...booths.map((b) => ({ id: b.id, label: b.name.replace(/^บูธ/, "บูธ "), n: items.filter((i) => i.boothId === b.id).length, lead: <span className="h-3 w-3 rounded-sm" style={{ background: boothColor(b.prefix) }} aria-hidden="true" /> })),
      ];

  const needle = q.trim().toLowerCase();
  const shown = items.filter((i) => {
    if (needle && !i.name.toLowerCase().includes(needle)) return false;
    if (filter === "all") return true;
    if (area === "event") return i.boothId === filter;
    return filter === "none" ? !i.categoryId : i.categoryId === filter;
  });
  // "จัดลำดับ" works on the menu you are looking at (the chosen category or booth; search is ignored). The shop menu is one list; booths each have their own.
  const inFilter = items.filter((i) => (filter === "all" ? true : area === "event" ? i.boothId === filter : filter === "none" ? !i.categoryId : i.categoryId === filter));
  const sortGroups: ReorderGroup[] = area === "shop"
    ? [{ boothId: "", title: filter === "all" ? null : pills.find((p) => p.id === filter)?.label ?? null, items: inFilter }]
    : booths.map((b) => ({ boothId: b.id, title: b.name, items: inFilter.filter((i) => i.boothId === b.id) })).filter((g) => g.items.length > 0);
  const closed = items.filter((i) => !i.active).length;
  const withPhoto = items.filter((i) => !!i.imageUrl).length;
  // On a wide screen the first item is open by default, like the design, so the right pane is never an empty box.
  const active = sel ?? (wide ? shown[0]?.id ?? null : null);
  const current = active && active !== "new" ? items.find((i) => i.id === active) ?? null : null;
  const close = () => setSel(null);

  const form = active === "new"
    ? <ItemForm key="new" canUpload={canUpload} area={area} categories={categories} booths={booths} defaultBoothId={area === "event" && filter !== "all" ? filter : undefined} onDone={close} />
    : current ? <div className="grid gap-4"><ItemForm key={current.id} canUpload={canUpload} area={area} categories={categories} booths={booths} item={current} onDone={wide ? undefined : close} /><div className="border-t border-line pt-3"><DeleteItem id={current.id} name={current.name} /></div></div> : null;

  return (
    <PageContainer width="wide">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="num mr-auto min-w-0 text-ink-soft">{`${items.length} รายการ${withPhoto > 0 ? ` · มีรูป ${withPhoto}` : ""}${closed > 0 ? ` · ปิดขาย ${closed}` : ""}`}</p>
        <ManageActions><div className="flex gap-2"><button type="button" className="btn" onClick={() => setSorting(true)} disabled={sortGroups.every((g) => g.items.length < 2)}>จัดลำดับ</button><button type="button" className="btn btn-brand" onClick={() => setSel("new")} disabled={area === "event" && booths.length === 0}><IconPlus width={20} height={20} aria-hidden="true" /> เพิ่มเมนู</button></div></ManageActions>
      </div>

      {area === "event" && booths.length === 0 ? (
        <EmptyState title="ยังไม่มีบูธ" hint="ไปสร้างบูธที่หน้า “บูธ” ก่อน แล้วค่อยเพิ่มเมนู" />
      ) : (
        <div ref={paneBox} className="@container"><div className="@min-[52rem]:grid @min-[52rem]:grid-cols-[minmax(0,1fr)_minmax(22rem,25rem)] @min-[52rem]:items-start @min-[52rem]:gap-4">
          <div className="min-w-0">
            <div className="relative">
              <IconSearch width={20} height={20} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-faint" />
              <input className="field !rounded-full !border-line !pl-12" type="search" placeholder="ค้นหาเมนู…" aria-label="ค้นหาเมนู" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="mt-3 flex items-center gap-3">
            <div className="hscroll -mx-4 flex min-w-0 flex-1 gap-2 overflow-x-auto px-4 py-1 lg:mx-0 lg:px-0" role="tablist" aria-label="กรอง">
              {pills.map((p) => (
                <button key={p.id} role="tab" aria-selected={filter === p.id} onClick={() => setFilter(p.id)}
                  className={`inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors ${filter === p.id ? "bg-ink text-paper" : "bg-slip text-ink-soft ring-1 ring-line-strong hover:text-ink"}`}>
                  {p.lead}{p.label} <span className="num opacity-80">{p.n}</span>
                </button>
              ))}
            </div>
            <div className="hidden shrink-0 lg:block"><CategoryManager categories={categories} withStation={area === "shop"} area={area} compact /></div>
            </div>

            {shown.length === 0 ? (
              <div className="mt-4"><EmptyState title={items.length === 0 ? "ยังไม่มีเมนู" : "ไม่พบเมนู"} hint={items.length === 0 ? "กด “เพิ่มเมนู” เพื่อเริ่ม" : "ลองเปลี่ยนคำค้นหรือหมวด"} /></div>
            ) : (
              <ul className="card mt-3 divide-y divide-line overflow-hidden">
                {shown.map((it) => {
                  const on = it.id === active;
                  const cat = catOf(it.categoryId);
                  const low = it.trackStock && isLow(it.stock);
                  const where = area === "event" ? boothOf(it.boothId)?.name : cat?.name;
                  return (
                    <li key={it.id} className={`flex items-center ${on ? "bg-paper-deep" : ""}`}>
                      <button type="button" onClick={() => setSel(it.id)} aria-current={on ? "true" : undefined}
                        className={`flex min-h-[4.5rem] min-w-0 flex-1 items-center gap-3 lg:min-h-16 border-l-4 py-2 pl-3 pr-3 text-left transition-colors hover:bg-paper-deep ${on ? "border-brand bg-paper-deep" : "border-transparent"} ${isOn(it) ? "" : "bg-paper-deep text-ink-soft"}`}>
                        <MenuImg src={it.imageUrl} width={52} height={52} className="h-14 w-14 shrink-0 rounded-xl object-cover"
                          fallback={<span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-herb-wash text-brand" aria-hidden="true"><ItemIcon item={it} categories={categories} width={22} height={22} /></span>} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[0.9375rem] font-medium">{it.name}</span>
                          <span className="flex min-w-0 items-center gap-1.5 text-sm text-ink-soft">
                            <span className="truncate">{where ?? "ไม่มีหมวด"} · {it.trackStock ? "ตัดสต็อก" : "ไม่ตัดสต็อก"}</span>
                            {it.trackStock && (it.stock <= 0 ? <span className="shrink-0 rounded-full bg-chili-wash px-2 text-xs font-bold text-chili-deep">หมด</span> : <span className={`num shrink-0 ${low ? "rounded-full bg-sun-wash px-2 text-xs font-bold text-mustard" : ""}`}>{low ? "" : "· "}เหลือ {it.stock}</span>)}
                            {!isOn(it) && <Badge className="shrink-0">ปิดขาย</Badge>}
                          </span>
                        </span>
                        <span className="num shrink-0 text-base font-semibold">฿{baht(it.price)}</span>
                        
                      </button>
                      <button type="button" role="switch" aria-checked={isOn(it)} aria-label={`เปิดขาย ${it.name}`} onClick={() => flip(it)}
                        className={`relative mx-3 h-7 w-12 shrink-0 rounded-full transition-colors ${isOn(it) ? "bg-brand" : "bg-line-strong"}`}>
                        <span className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${isOn(it) ? "translate-x-5" : ""}`} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mt-6 flex justify-center lg:hidden"><CategoryManager categories={categories} withStation={area === "shop"} area={area} /></div>
          </div>

          {/* ≥1024: the form sits beside the list */}
          <aside className="hidden min-w-0 @min-[52rem]:sticky @min-[52rem]:top-6 @min-[52rem]:block" aria-label="แก้ไขเมนู">
            {form ? (
              <div className="card p-5">
                <h2 className="mb-4 text-lg font-semibold">{active === "new" ? "เพิ่มเมนูใหม่" : "แก้ไขเมนู"}</h2>
                {wide && form}
              </div>
            ) : (
              <div className="empty">เลือกเมนูทางซ้ายเพื่อแก้ไข หรือกด “เพิ่มเมนู”</div>
            )}
          </aside>
        </div></div>
      )}

      <ReorderSheet key={`${filter}`} open={sorting} onClose={() => setSorting(false)} groups={sortGroups} />

      {/* <1024: the same form in a bottom sheet */}
      <Sheet open={!wide && form !== null} onClose={close} title={active === "new" ? "เพิ่มเมนูใหม่" : current?.name ?? ""}>
        {!wide && form}
      </Sheet>
    </PageContainer>
  );
}
