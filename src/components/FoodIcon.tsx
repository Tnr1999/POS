import type { SVGProps } from "react";
import { type FoodKind, foodIcon, iconForItem } from "@/lib/foodIcon";
import { IconCup, IconDessert, IconNoodle, IconRiceBowl } from "@/components/icons";
import { ICON_ART } from "@/components/menuIconArt";

type Cat = { id: string; name: string; icon?: string | null; station?: string | null };

/** One picture by key. The four guessed kinds keep their original drawings; every other key is in menuIconArt. */
export function Kind({ kind, ...p }: { kind: FoodKind } & SVGProps<SVGSVGElement>) {
  if (kind === "cup") return <IconCup {...p} />;
  if (kind === "dessert") return <IconDessert {...p} />;
  if (kind === "noodle") return <IconNoodle {...p} />;
  const art = ICON_ART[kind];
  if (!art) return <IconRiceBowl {...p} />;
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
      {art}
    </svg>
  );
}

/** The picture for a dish: its own pick, its category's pick, then a guess from the category and the name. */
export function ItemIcon({ item, categories, ...p }: { item: { name: string; icon?: string | null; categoryId?: string | null; station?: string | null }; categories: Cat[] } & SVGProps<SVGSVGElement>) {
  return <Kind kind={iconForItem(item, categories)} {...p} />;
}

/** The picture for a category: its own pick, else a guess from its name. */
export function CategoryIcon({ name, station, icon, ...p }: { name?: string | null; station?: string | null; icon?: string | null } & SVGProps<SVGSVGElement>) {
  return <Kind kind={foodIcon(name, station, icon)} {...p} />;
}
