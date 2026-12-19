"use client";

import { useState } from "react";
import { IconChevronRight, IconPlus } from "@/components/icons";
import { Sheet } from "@/components/Sheet";
import { Badge } from "@/components/ui";
import { CategoryForm, DeleteCategory, ItemForm } from "./MenuForms";

type Cat = { id: string; name: string; icon?: string | null; station?: "KITCHEN" | "BAR" };
type Booth = { id: string; name: string };

/** "+ เพิ่มเมนู": the item form in a sheet; saving closes it. */
export function AddItemButton({ area, categories, booths }: { area: "shop" | "event"; categories: Cat[]; booths: Booth[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-brand" onClick={() => setOpen(true)}>
        <IconPlus width={20} height={20} aria-hidden="true" /> เพิ่มเมนู
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="เพิ่มเมนูใหม่">
        <ItemForm area={area} categories={categories} booths={booths} onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

/** Categories live behind one quiet button so the page is about the menu, not about its housekeeping. */
export function CategoryManager({ categories, withStation, area, compact = false }: { categories: Cat[]; withStation: boolean; area: "shop" | "event"; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {compact
        ? <button type="button" className="min-h-11 whitespace-nowrap px-2 text-sm font-semibold text-brand-deep" onClick={() => setOpen(true)}>แก้หมวด</button>
        : <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>จัดการหมวดหมู่ · <span className="num">{categories.length}</span> หมวด</button>}
      <Sheet open={open} onClose={() => setOpen(false)} title="จัดการหมวดหมู่">
        <div className="space-y-5">
          <p className="hint">ใช้ร่วมกันทั้งเมนูร้านและเมนูบูธ{area === "event" ? " (หมวดมีผลเมื่อบูธมีมากกว่า 1 หมวด)" : ""}</p>
          <CategoryForm withStation={withStation} />
          {categories.length > 0 && (
            <ul className="card divide-y divide-line overflow-hidden">
              {categories.map((c) => (
                <li key={c.id}>
                  <details className="group">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 hover:bg-paper-deep/60 [&::-webkit-details-marker]:hidden">
                      <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                      {withStation && <Badge tone={c.station === "BAR" ? "info" : "neutral"}>{c.station === "BAR" ? "บาร์" : "ครัว"}</Badge>}
                      <IconChevronRight className="text-ink-faint transition-transform group-open:rotate-90" width={18} height={18} aria-hidden="true" />
                    </summary>
                    <div className="border-t border-line bg-paper p-4">
                      <CategoryForm category={c} withStation={withStation} extra={<DeleteCategory id={c.id} name={c.name} />} />
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Sheet>
    </>
  );
}
