import { baht } from "@/lib/money";
import { ItemIcon } from "@/components/FoodIcon";
import { MenuImg } from "@/components/MenuImg";
import { isLow } from "@/lib/stock";
import { type CardItem } from "@/components/pos/MenuCard";

type Cat = { id: string; name: string; icon?: string | null; station?: string | null };

/** First consonant of a name (leading vowels เ แ โ ใ ไ skipped), the stand-in picture when a dish has neither a photo nor an icon. */
const initial = (name: string) => [...name.trim()].find((c) => !"เแโใไ".includes(c)) ?? "•";

/**
 * Booth menu tile (design B): an 18px card with a 2:1 (16:10 from tablet up) picture slot, the name on two lines, the price on the
 * bottom row with the stock tag beside it. In the basket it wears a 2px moss border and a round count in the picture's corner.
 * Booth only: the restaurant keeps MenuCard.
 */
export function BoothTile({ item, qty, hint, maxed, onAdd, categories = [] }: { item: CardItem; qty: number; hint?: string; maxed?: boolean; onAdd: () => void; categories?: Cat[] }) {
  const out = item.trackStock && item.stock <= 0;
  const low = !out && item.trackStock && isLow(item.stock);
  return (
    <button
      className={`relative flex h-full min-h-[8.25rem] w-full flex-col gap-1.5 rounded-[18px] p-2 pb-2.5 text-left transition-[transform] duration-150 ease-out active:scale-[.97] disabled:cursor-not-allowed motion-reduce:transition-none motion-reduce:active:scale-100 ${out ? "bg-transparent shadow-[inset_0_0_0_1.5px_var(--color-bd)] text-ink-faint" : `bg-slip shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1px_rgb(43_33_26/.08)] hover:shadow-[0_1px_2px_rgb(43_33_26/.07),0_0_0_1.5px_var(--color-bd)] ${qty > 0 ? "!shadow-[inset_0_0_0_2px_var(--color-brand)]" : ""}`}`}
      onClick={onAdd}
      disabled={out || maxed}
      title={item.name}
      aria-label={`เพิ่ม ${item.name} ราคา ${baht(item.price)} บาท${qty > 0 ? ` ในตะกร้า ${qty}` : ""}${out ? " หมดแล้ว" : ""}`}
    >
      <span className={`relative grid aspect-[2/1] w-full shrink-0 place-items-center overflow-hidden rounded-xl bg-paper-deep text-ink-soft sm:aspect-[16/10] ${out ? "opacity-50 grayscale" : ""}`}>
        <MenuImg src={item.imageUrl} width={400} height={250} className="absolute inset-0 h-full w-full object-cover"
          fallback={item.icon || categories.length ? <span className="absolute inset-0 grid place-items-center bg-brand-wash text-brand-deep"><ItemIcon item={item} categories={categories} width={32} height={32} /></span> : <span className="py-0.5 text-3xl font-semibold leading-[1.3] text-ink-faint" aria-hidden="true">{initial(item.name)}</span>} />
        {qty > 0 && <span key={qty} className="num pop absolute right-1.5 top-1.5 grid h-8 min-w-8 place-items-center rounded-full bg-brand px-2 text-base font-bold leading-none text-onbrand ring-2 ring-slip" aria-hidden="true">{qty}</span>}
      </span>
      <span className="line-clamp-2 min-h-[calc(1rem*1.5*2+2px)] w-full break-words px-1 pb-0 pt-0.5 text-base font-semibold leading-[1.5] [overflow-wrap:anywhere]">{item.name}</span>
      {hint && <span className="block px-1 text-xs leading-[1.5] text-ink-faint">{hint}</span>}
      <span className="mt-auto flex items-center justify-between gap-1.5 px-1">
        <span className={`num whitespace-nowrap text-lg font-bold leading-[1.2] ${out ? "text-ink-faint" : ""}`}>฿{baht(item.price)}</span>
        {item.trackStock && <span className={`num inline-flex min-h-6 items-center whitespace-nowrap rounded-lg px-2 text-[0.78rem] font-semibold leading-[1.4] ${out ? "bg-paper-deep text-ink-soft" : low ? "bg-mustard-wash text-mustard" : "bg-paper-deep text-ink-soft"}`}>{out ? "หมด" : `เหลือ ${item.stock}`}</span>}
      </span>
    </button>
  );
}
