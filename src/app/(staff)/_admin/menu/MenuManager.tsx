"use client";

import { useState, useSyncExternalStore } from "react";
import { ItemIcon, CategoryIcon } from "@/components/FoodIcon";
import { distinctIconIds } from "@/lib/foodIcon";
import { IconAll, IconChevronRight, IconPlus, IconSearch } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { Sheet } from "@/components/Sheet";
import { Badge, EmptyState, PageContainer } from "@/components/ui";
import { boothColor } from "@/lib/boothColor";
import { baht } from "@/lib/money";
import { isLow } from "@/lib/stock";
import { DeleteItem, ItemForm } from "./MenuForms";
import { CategoryManager } from "./MenuSheets";

type Station = "KITCHEN" | "BAR";
type Cat = { id: string; name: string; station?: Station };
type Booth = { id: string; name: string; prefix: string };
type Item = { id: string; name: string; description: string | null; price: number; imageUrl: string | null; active: boolean; trackStock: boolean; stock: number; categoryId: string | null; station?: Station | null; boothId: string | null; options?: unknown };

/** The page is two panes from 1024px (list | form) and a bottom sheet below it; this tells which. */
function useWide() {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia("(min-width: 1024px)"); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => false,
  );
}

/** Menu admin for one area. List with search and filter pills; editing is a side pane on wide screens, a sheet otherwise. */
export function MenuManager({ area, items, categories, booths, canUpload = false }: { area: "shop" | "event"; items: Item[]; categories: Cat[]; booths: Booth[]; canUpload?: boolean }) {
  const wide = useWide();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [sel, setSel] = useState<string | null>(null); // item id, "new", or null
  const catOf = (id: string | null) => categories.find((c) => c.id === id);
  const boothOf = (id: string | null) => booths.find((b) => b.id === id);

  const iconed = distinctIconIds(categories);
  const pills: { id: string; label: string; n: number; lead: React.ReactNode }[] = area === "shop"
    ? [
        { id: "all", label: "ทั้งหมด", n: items.length, lead: <IconAll width={18} height={18} /> },
        ...categories.map((c) => ({ id: c.id, label: c.name, n: items.filter((i) => i.categoryId === c.id).length, lead: iconed.has(c.id) ? <CategoryIcon name={c.name} station={c.station} width={18} height={18} /> : null })),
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
  const closed = items.filter((i) => !i.active).length;
  const withPhoto = items.filter((i) => !!i.imageUrl).length;
  const current = sel && sel !== "new" ? items.find((i) => i.id === sel) ?? null : null;
  const close = () => setSel(null);

  const form = sel === "new"
    ? <ItemForm key="new" canUpload={canUpload} area={area} categories={categories} booths={booths} defaultBoothId={area === "event" && filter !== "all" ? filter : undefined} onDone={close} />
    : current ? <div className="grid gap-4"><ItemForm key={current.id} canUpload={canUpload} area={area} categories={categories} booths={booths} item={current} onDone={wide ? undefined : close} /><div className="border-t border-line pt-3"><DeleteItem id={current.id} name={current.name} /></div></div> : null;

  return (
    <PageContainer width="xl">
      <PageHeader
        title="เมนู"
        hint={`${items.length} รายการ${withPhoto > 0 ? ` · มีรูป ${withPhoto}` : ""}${closed > 0 ? ` · ปิดขาย ${closed}` : ""}`}
        actions={<button type="button" className="btn btn-brand" onClick={() => setSel("new")} disabled={area === "event" && booths.length === 0}><IconPlus width={20} height={20} aria-hidden="true" /> เพิ่มเมนู</button>}
      />

      {area === "event" && booths.length === 0 ? (
        <EmptyState title="ยังไม่มีบูธ" hint="ไปสร้างบูธที่หน้า “บูธ” ก่อน แล้วค่อยเพิ่มเมนู" />
      ) : (
        <div className="lg:grid lg:grid-cols-[minmax(22rem,26rem)_1fr] lg:items-start lg:gap-8">
          <div className="min-w-0">
            <div className="relative">
              <IconSearch width={20} height={20} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-faint" />
              <input className="field !pl-12" type="search" placeholder="ค้นหาเมนู…" aria-label="ค้นหาเมนู" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 py-1 lg:mx-0 lg:px-0" role="tablist" aria-label="กรอง">
              {pills.map((p) => (
                <button key={p.id} role="tab" aria-selected={filter === p.id} onClick={() => setFilter(p.id)}
                  className={`inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors ${filter === p.id ? "bg-ink text-paper" : "bg-slip text-ink-soft ring-1 ring-line-strong hover:text-ink"}`}>
                  {p.lead}{p.label} <span className="num opacity-80">{p.n}</span>
                </button>
              ))}
            </div>

            {shown.length === 0 ? (
              <div className="mt-4"><EmptyState title={items.length === 0 ? "ยังไม่มีเมนู" : "ไม่พบเมนู"} hint={items.length === 0 ? "กด “เพิ่มเมนู” เพื่อเริ่ม" : "ลองเปลี่ยนคำค้นหรือหมวด"} /></div>
            ) : (
              <ul className="card mt-3 divide-y divide-line overflow-hidden">
                {shown.map((it) => {
                  const on = it.id === sel;
                  const cat = catOf(it.categoryId);
                  const low = it.trackStock && isLow(it.stock);
                  const where = area === "event" ? boothOf(it.boothId)?.name : cat?.name;
                  return (
                    <li key={it.id}>
                      <button type="button" onClick={() => setSel(it.id)} aria-current={on ? "true" : undefined}
                        className={`flex min-h-[4.5rem] w-full items-center gap-3 lg:min-h-16 border-l-4 py-2 pl-3 pr-3 text-left transition-colors hover:bg-paper-deep ${on ? "border-brand bg-paper-deep" : "border-transparent"} ${it.active ? "" : "bg-paper-deep text-ink-soft"}`}>
                        {it.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={it.imageUrl} alt="" width={52} height={52} loading="lazy" className="h-[3.25rem] w-[3.25rem] shrink-0 rounded-md object-cover lg:h-10 lg:w-10" />
                        ) : (
                          <span className="grid h-[3.25rem] w-[3.25rem] shrink-0 place-items-center rounded-md bg-paper-deep text-ink-faint lg:h-10 lg:w-10" aria-hidden="true"><ItemIcon item={it} categories={categories} width={22} height={22} /></span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[0.9375rem] font-medium">{it.name}</span>
                          <span className="flex min-w-0 items-center gap-1.5 text-sm text-ink-soft">
                            <span className="truncate">{where ?? "ไม่มีหมวด"}</span>
                            {it.trackStock && <span className={`num shrink-0 ${low ? "font-bold text-chili-deep" : ""}`}>· เหลือ {it.stock}</span>}
                            {!it.active && <Badge className="shrink-0">ปิดขาย</Badge>}
                          </span>
                        </span>
                        <span className="num shrink-0 text-base font-semibold">฿{baht(it.price)}</span>
                        <IconChevronRight className="shrink-0 text-ink-faint" width={18} height={18} aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mt-6 flex justify-center lg:justify-start"><CategoryManager categories={categories} withStation={area === "shop"} area={area} /></div>
          </div>

          {/* ≥1024: the form sits beside the list */}
          <aside className="hidden lg:sticky lg:top-6 lg:block" aria-label="แก้ไขเมนู">
            {form ? (
              <div className="card p-5">
                <h2 className="mb-4 text-lg font-semibold">{sel === "new" ? "เพิ่มเมนูใหม่" : current?.name}</h2>
                {wide && form}
              </div>
            ) : (
              <div className="empty">เลือกเมนูทางซ้ายเพื่อแก้ไข หรือกด “เพิ่มเมนู”</div>
            )}
          </aside>
        </div>
      )}

      {/* <1024: the same form in a bottom sheet */}
      <Sheet open={!wide && form !== null} onClose={close} title={sel === "new" ? "เพิ่มเมนูใหม่" : current?.name ?? ""}>
        {!wide && form}
      </Sheet>
    </PageContainer>
  );
}
