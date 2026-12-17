import type { SVGProps } from "react";
import { type FoodKind, foodIcon, iconForItem } from "@/lib/foodIcon";
import { IconCup, IconDessert, IconNoodle, IconRiceBowl } from "@/components/icons";

type Cat = { id: string; name: string; station?: string | null };

function Kind({ kind, ...p }: { kind: FoodKind } & SVGProps<SVGSVGElement>) {
  if (kind === "cup") return <IconCup {...p} />;
  if (kind === "dessert") return <IconDessert {...p} />;
  if (kind === "noodle") return <IconNoodle {...p} />;
  return <IconRiceBowl {...p} />;
}

/** The food icon for a dish (by its category, then its name). */
export function ItemIcon({ item, categories, ...p }: { item: { name: string; categoryId?: string | null; station?: string | null }; categories: Cat[] } & SVGProps<SVGSVGElement>) {
  return <Kind kind={iconForItem(item, categories)} {...p} />;
}

/** The food icon for a category name. */
export function CategoryIcon({ name, station, ...p }: { name?: string | null; station?: string | null } & SVGProps<SVGSVGElement>) {
  return <Kind kind={foodIcon(name, station)} {...p} />;
}
