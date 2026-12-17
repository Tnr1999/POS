import { baht } from "@/lib/money";
import { CategoryIcon, ItemIcon } from "@/components/FoodIcon";
import { IconAll } from "@/components/icons";
import { isLow } from "@/lib/stock";

export type CardItem = { id: string; name: string; price: number; imageUrl: string | null; trackStock: boolean; stock: number; categoryId?: string | null; station?: string | null };
type Cat = { id: string; name: string; station?: string | null };

/**
 * One dish on the till, kept short so a phone shows a dozen: a photo (or a food icon) in a small tile, the name and the price.
 * Selecting it rings it in the brand colour with a count badge; a stock tag says when it is running out.
 */
export function MenuCard({ item, qty, hint, maxed, onAdd, categories = [] }: { item: CardItem; qty: number; hint?: string; maxed?: boolean; onAdd: () => void; categories?: Cat[] }) {
  const out = item.trackStock && item.stock <= 0;
  const low = !out && item.trackStock && isLow(item.stock);
  return (
    <button
      className={`relative flex h-full min-h-[5.5rem] w-full flex-col items-start gap-1 rounded-lg bg-slip p-2.5 text-left transition-[transform] duration-150 ease-out active:scale-[.98] disabled:cursor-not-allowed ${out ? "border border-dashed border-bd text-ink-soft" : qty > 0 ? "border-2 border-brand p-[9px]" : "border border-line-strong hover:border-bd"}`}
      onClick={onAdd}
      disabled={out || maxed}
      aria-label={`เพิ่ม ${item.name} ราคา ${baht(item.price)} บาท${qty > 0 ? ` ในออเดอร์ ${qty}` : ""}${out ? " หมดแล้ว" : ""}`}
    >
      {item.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.imageUrl} alt="" loading="lazy" width={28} height={28} className={`h-7 w-7 shrink-0 rounded-md object-cover ${out ? "opacity-50 grayscale" : ""}`} />
      ) : (
        <ItemIcon item={item} categories={categories} width={24} height={24} className={`shrink-0 ${out ? "text-ink-soft" : "text-brand"}`} />
      )}
      {qty > 0 && <span className="num absolute right-1.5 top-1.5 grid h-6 min-w-6 place-items-center rounded-md bg-brand px-1.5 text-sm font-bold text-onbrand" aria-hidden="true">{qty}</span>}
      <span className="line-clamp-2 block w-full break-words text-sm font-medium leading-tight">{item.name}</span>
      {hint && <span className="block text-xs text-ink-soft">{hint}</span>}
      <span className="mt-auto flex w-full flex-wrap items-baseline justify-between gap-x-1 gap-y-1">
        <span className="num whitespace-nowrap text-base font-semibold leading-none">฿{baht(item.price)}</span>
        {item.trackStock && (
          <span className={`num whitespace-nowrap text-xs font-semibold leading-none ${out ? "rounded bg-ink px-1.5 py-1 text-paper" : low ? "text-chili-deep" : "text-ink-soft"}`}>{out ? "หมดแล้ว" : `เหลือ ${item.stock}`}</span>
        )}
      </span>
    </button>
  );
}

/** The row of category pills above the menu: icon + name on one line, scrolling sideways; the chosen one turns yellow. */
export function CategoryTiles({ categories, value, onChange }: { categories: Cat[]; value: string; onChange: (id: string) => void }) {
  const all = [{ id: "all", name: "ทั้งหมด", station: null as string | null }, ...categories];
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 lg:-mx-6 lg:px-6" role="tablist" aria-label="หมวดหมู่">
      {all.map((c) => {
        const on = value === c.id;
        return (
          <button
            key={c.id} role="tab" aria-selected={on} onClick={() => onChange(c.id)}
            className={`inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors ${on ? "bg-sun text-onsun ring-2 ring-ink" : "bg-slip text-ink-soft ring-1 ring-line hover:text-ink"}`}
          >
            {c.id === "all" ? <IconAll width={18} height={18} /> : <CategoryIcon name={c.name} station={c.station} width={18} height={18} />}
            {c.name}
          </button>
        );
      })}
    </div>
  );
}
