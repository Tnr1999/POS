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
  return (
    <button
      className={`relative flex h-full min-h-[7.5rem] w-full flex-col items-center gap-1.5 rounded-2xl bg-slip p-3 text-center transition-[transform] duration-150 ease-out active:scale-[.97] disabled:cursor-not-allowed ${qty > 0 ? "ring-2 ring-brand" : "ring-1 ring-line hover:ring-edge"}`}
      onClick={onAdd}
      disabled={out || maxed}
      aria-label={`เพิ่ม ${item.name} ราคา ${baht(item.price)} บาท${qty > 0 ? ` ในออเดอร์ ${qty}` : ""}${out ? " หมดแล้ว" : ""}`}
    >
      <span className={`grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-sun-wash text-brand ${out ? "opacity-50 grayscale" : ""}`}>
        {item.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.imageUrl} alt="" loading="lazy" width={44} height={44} className="h-full w-full object-cover" />
        ) : (
          <ItemIcon item={item} categories={categories} width={30} height={30} />
        )}
      </span>
      {qty > 0 && <span className="num absolute right-1.5 top-1.5 grid h-6 min-w-6 place-items-center rounded-full bg-brand px-1.5 text-sm font-bold text-onbrand" aria-hidden="true">{qty}</span>}
      <span className="line-clamp-2 block w-full break-words text-sm font-medium leading-tight">{item.name}</span>
      {hint && <span className="-mt-1 block text-xs font-medium text-ink-soft">{hint}</span>}
      <span className="num mt-auto text-base font-semibold leading-none">฿{baht(item.price)}</span>
      {item.trackStock && (
        <span className={`num rounded-full px-2 py-0.5 text-xs font-semibold leading-none ${out ? "bg-ink text-paper" : isLow(item.stock) ? "bg-chili-wash text-chili-deep" : "bg-paper-deep text-ink-soft"}`}>{out ? "หมดแล้ว" : `เหลือ ${item.stock}`}</span>
      )}
    </button>
  );
}

/** The row of category pills above the menu: icon + name on one line, scrolling sideways; the chosen one turns yellow. */
export function CategoryTiles({ categories, value, onChange }: { categories: Cat[]; value: string; onChange: (id: string) => void }) {
  const all = [{ id: "all", name: "ทั้งหมด", station: null as string | null }, ...categories];
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:-mx-6 md:px-6" role="tablist" aria-label="หมวดหมู่">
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
