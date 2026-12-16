import { baht } from "@/lib/money";
import { letterOf } from "@/lib/letter";
import { isLow } from "@/lib/stock";

export type CardItem = { id: string; name: string; price: number; imageUrl: string | null; trackStock: boolean; stock: number };

/**
 * One dish on the till: a round photo (or its first letter) on a sunny disc, the name and the price.
 * Selecting it ringed in the brand colour with a count badge; a stock tag says when it is running out.
 */
export function MenuCard({ item, qty, hint, maxed, onAdd }: { item: CardItem; qty: number; hint?: string; maxed?: boolean; onAdd: () => void }) {
  const out = item.trackStock && item.stock <= 0;
  return (
    <button
      className={`group relative flex h-full w-full flex-col items-center gap-2 rounded-[1.75rem] bg-slip px-3 pb-4 pt-5 text-center shadow-[var(--shadow-card)] transition-[transform,box-shadow] duration-150 ease-out active:scale-[.97] disabled:cursor-not-allowed ${qty > 0 ? "ring-[3px] ring-brand" : "ring-1 ring-line hover:ring-edge"}`}
      onClick={onAdd}
      disabled={out || maxed}
      aria-label={`เพิ่ม ${item.name} ราคา ${baht(item.price)} บาท${qty > 0 ? ` ในออเดอร์ ${qty}` : ""}${out ? " หมดแล้ว" : ""}`}
    >
      <span className={`relative grid h-24 w-24 place-items-center overflow-hidden rounded-full bg-sun-wash sm:h-28 sm:w-28 ${out ? "opacity-50 grayscale" : ""}`}>
        {item.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.imageUrl} alt="" loading="lazy" width={112} height={112} className="h-full w-full object-cover" />
        ) : (
          <span className="display text-5xl font-semibold leading-none text-brand" aria-hidden="true">{letterOf(item.name)}</span>
        )}
      </span>
      {qty > 0 && <span className="num absolute right-3 top-3 grid h-8 min-w-8 place-items-center rounded-full bg-brand px-2 text-base font-bold text-onbrand" aria-hidden="true">{qty}</span>}
      {item.trackStock && (
        <span className={`num absolute left-3 top-3 rounded-full px-2.5 py-0.5 text-xs font-semibold ${out ? "bg-ink text-paper" : isLow(item.stock) ? "bg-chili-wash text-chili-deep" : "bg-paper-deep text-ink-soft"}`}>{out ? "หมดแล้ว" : `เหลือ ${item.stock}`}</span>
      )}
      <span className="line-clamp-2 block min-h-[2.6em] font-medium leading-snug">{item.name}</span>
      {hint && <span className="-mt-1.5 block text-xs font-medium text-ink-faint">{hint}</span>}
      <span className="num display text-lg font-bold leading-none text-ink-soft">฿{baht(item.price)}</span>
    </button>
  );
}

/** The row of category tiles above the menu: a letter tile with the name under it; the chosen one turns yellow. */
export function CategoryTiles({ categories, value, onChange }: { categories: { id: string; name: string }[]; value: string; onChange: (id: string) => void }) {
  const all = [{ id: "all", name: "ทั้งหมด" }, ...categories];
  return (
    <div className="flex gap-3 overflow-x-auto px-1 py-1" role="tablist" aria-label="หมวดหมู่">
      {all.map((c) => {
        const on = value === c.id;
        return (
          <button
            key={c.id} role="tab" aria-selected={on} onClick={() => onChange(c.id)}
            className={`flex min-w-[4.75rem] shrink-0 flex-col items-center gap-2 rounded-2xl px-2 pb-2 pt-2.5 text-[0.8125rem] font-medium transition-colors ${on ? "text-ink" : "text-ink-soft hover:text-ink"}`}
          >
            <span className={`display grid h-14 w-14 place-items-center rounded-2xl text-xl font-semibold transition-colors ${on ? "bg-sun text-onsun shadow-[0_0_0_2px_var(--color-ink)]" : "bg-slip text-ink-soft shadow-[var(--shadow-card)] ring-1 ring-line"}`} aria-hidden="true">{c.id === "all" ? "∗" : letterOf(c.name)}</span>
            {c.name}
          </button>
        );
      })}
    </div>
  );
}
