import { useState, useSyncExternalStore } from "react";
import { baht } from "@/lib/money";
import { CategoryIcon, ItemIcon } from "@/components/FoodIcon";
import { IconAll, IconImage, IconList } from "@/components/icons";
import { isLow } from "@/lib/stock";
import { distinctIconIds } from "@/lib/foodIcon";

export type CardItem = { id: string; name: string; price: number; imageUrl: string | null; trackStock: boolean; stock: number; categoryId?: string | null; station?: string | null };
type Cat = { id: string; name: string; station?: string | null };

/**
 * One dish on the till, kept short so a phone shows a dozen: a photo (or a food icon) in a small tile, the name and the price.
 * Selecting it rings it in the brand colour with a count badge; a stock tag says when it is running out.
 */
export function MenuCard({ item, qty, hint, maxed, onAdd, categories = [], photo = false }: { item: CardItem; qty: number; hint?: string; maxed?: boolean; onAdd: () => void; categories?: Cat[]; /** photo mode: a 4:3 picture on top of every card (a food icon stands in when there is none) */ photo?: boolean }) {
  const out = item.trackStock && item.stock <= 0;
  const low = !out && item.trackStock && isLow(item.stock);
  const [broken, setBroken] = useState<string | null>(null);
  if (photo) {
    const showImg = !!item.imageUrl && broken !== item.imageUrl;
    return (
      <button
        className={`relative flex h-full w-full flex-col overflow-hidden rounded-lg bg-slip text-left transition-[transform] duration-150 ease-out active:scale-[.98] disabled:cursor-not-allowed ${out ? "border border-dashed border-bd text-ink-soft" : qty > 0 ? "border border-brand ring-1 ring-brand" : "border border-line-strong hover:border-bd"}`}
        onClick={onAdd}
        disabled={out || maxed}
        aria-label={`เพิ่ม ${item.name} ราคา ${baht(item.price)} บาท${qty > 0 ? ` ในออเดอร์ ${qty}` : ""}${out ? " หมดแล้ว" : ""}`}
      >
        <span className="relative block aspect-[4/3] w-full shrink-0 overflow-hidden bg-paper-deep">
          {showImg ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.imageUrl!} alt="" loading="lazy" width={400} height={300} onError={() => setBroken(item.imageUrl)} className={`absolute inset-0 h-full w-full object-cover ${out ? "opacity-50 grayscale" : ""}`} />
          ) : (
            <span className="absolute inset-0 grid place-items-center text-ink-faint"><ItemIcon item={item} categories={categories} width={26} height={26} /></span>
          )}
          {qty > 0 && <span className="num absolute right-1.5 top-1.5 grid h-6 min-w-6 place-items-center rounded-md border-[1.5px] border-slip bg-brand px-1.5 text-sm font-bold text-onbrand" aria-hidden="true">{qty}</span>}
          {item.trackStock && (
            <span className={`num absolute bottom-1.5 left-1.5 whitespace-nowrap rounded px-1.5 py-1 text-xs font-semibold leading-none ${out ? "bg-ink text-paper" : low ? "bg-slip text-chili-deep" : "bg-slip text-ink-soft"}`}>{out ? "หมด" : `เหลือ ${item.stock}`}</span>
          )}
        </span>
        <span className="flex min-h-0 flex-1 flex-col gap-1 p-2.5">
          <span className="line-clamp-2 block w-full break-words text-sm font-medium leading-[1.45]">{item.name}</span>
          {hint && <span className="block text-xs text-ink-soft">{hint}</span>}
          <span className={`num mt-auto whitespace-nowrap pt-1 text-base font-semibold leading-none ${out ? "line-through" : ""}`}>฿{baht(item.price)}</span>
        </span>
      </button>
    );
  }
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
      <span className="line-clamp-2 block w-full break-words text-sm font-medium leading-[1.45]">{item.name}</span>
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
  const iconed = distinctIconIds(categories);
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 lg:-mx-6 lg:px-6" role="tablist" aria-label="หมวดหมู่">
      {all.map((c) => {
        const on = value === c.id;
        return (
          <button
            key={c.id} role="tab" aria-selected={on} onClick={() => onChange(c.id)}
            className={`inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors ${on ? "bg-sun text-onsun ring-2 ring-ink" : "bg-slip text-ink-soft ring-1 ring-line hover:text-ink"}`}
          >
            {c.id === "all" ? <IconAll width={18} height={18} /> : iconed.has(c.id) ? <CategoryIcon name={c.name} station={c.station} width={18} height={18} /> : null}
            {c.name}
          </button>
        );
      })}
    </div>
  );
}

/* ---- photo / text view ---- */

const VIEW_KEY = "pos.menuView";
const viewListeners = new Set<() => void>();
const readView = () => { try { return localStorage.getItem(VIEW_KEY) === "text" ? "text" : "photo"; } catch { return "photo"; } };

/**
 * Photo mode only when at least one dish shown has a picture; otherwise the compact cards stay exactly as they were.
 * The person's choice (photo or text) is kept on this device only.
 */
export function useMenuView(items: { imageUrl: string | null }[]) {
  const pref = useSyncExternalStore(
    (cb) => { viewListeners.add(cb); window.addEventListener("storage", cb); return () => { viewListeners.delete(cb); window.removeEventListener("storage", cb); }; },
    readView,
    () => "photo",
  );
  const hasImages = items.some((i) => !!i.imageUrl);
  const set = (v: "photo" | "text") => { try { localStorage.setItem(VIEW_KEY, v); } catch { /* private mode: just this visit */ } viewListeners.forEach((f) => f()); };
  return { hasImages, photo: hasImages && pref === "photo", setView: set };
}

export const menuGridClass = (photo: boolean) => photo
  ? "grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-2 lg:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] lg:gap-3 2xl:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]"
  : "grid grid-cols-[repeat(auto-fill,minmax(min(100%,6.5rem),1fr))] gap-2 lg:grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] lg:gap-3 2xl:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))]";

/** Two-way switch "รูป | ตัวหนังสือ"; shown only when the menu has pictures. */
export function ViewToggle({ photo, setView }: { photo: boolean; setView: (v: "photo" | "text") => void }) {
  return (
    <div className="seg flex shrink-0" role="group" aria-label="มุมมองเมนู">
      <button type="button" className={`!min-h-11 !min-w-11 justify-center ${photo ? "!bg-slip !font-semibold !text-ink" : ""}`} aria-pressed={photo} aria-label="มุมมองรูป" onClick={() => setView("photo")}><IconImage width={20} height={20} aria-hidden="true" /></button>
      <button type="button" className={`!min-h-11 !min-w-11 justify-center ${!photo ? "!bg-slip !font-semibold !text-ink" : ""}`} aria-pressed={!photo} aria-label="มุมมองตัวหนังสือ" onClick={() => setView("text")}><IconList width={20} height={20} aria-hidden="true" /></button>
    </div>
  );
}
