import { isIconKey } from "./menuIcons";

/** A key from src/lib/menuIcons.ts: the four guessed kinds below, or anything the owner picked. */
export type FoodKind = string;
type Guess = "rice" | "noodle" | "cup" | "dessert";

// Category names say "drinks" plainly, so they get loose keywords. Dish names do not: "น้ำปลา", "น้ำพริก", "ขนมจีน", "ชาม" are food,
// so a dish name only counts when the word is unambiguous.
const CATEGORY_RULES: [RegExp, Guess][] = [
  [/เครื่องดื่ม|น้ำ|ชา|กาแฟ|นม|โซดา|เบียร์|ปั่น|สมูทตี้|โกโก้|drink|tea|coffee|beer|soda/i, "cup"],
  [/หวาน|ขนม|ไอศกรีม|ไอติม|เค้ก|เบเกอรี่|dessert|cake|ice/i, "dessert"],
  [/เส้น|ก๋วยเตี๋ยว|บะหมี่|ผัดไทย|ราดหน้า|ขนมจีน|สปาเกตตี|พาสต้า|noodle|pasta/i, "noodle"],
];
const DISH_RULES: [RegExp, Guess][] = [
  [/เส้น|ก๋วยเตี๋ยว|บะหมี่|ผัดไทย|ราดหน้า|ขนมจีน|ผัดซีอิ๊ว|สปาเกตตี|พาสต้า|มาม่า/, "noodle"],
  [/ไอศกรีม|ไอติม|บัวลอย|ข้าวเหนียวมะม่วง|เค้ก|ลอดช่อง|ทับทิมกรอบ/, "dessert"],
  [/เบียร์|โซดา|ชาไทย|ชาเขียว|ชาเย็น|ชานม|กาแฟ|โกโก้|นมสด|นมเย็น|น้ำแข็ง|น้ำส้ม|น้ำมะนาว|น้ำเปล่า|ลาเต้|อเมริกาโน่|สมูทตี้|ปั่น/, "cup"],
];
const match = (rules: [RegExp, Guess][], s?: string | null) => (s ? rules.find(([re]) => re.test(s))?.[1] : undefined);

/** Picture for a category: the one the owner picked, else by its name, else bar → cup, else a rice bowl. */
export function foodIcon(name?: string | null, station?: string | null, icon?: string | null): FoodKind {
  if (isIconKey(icon)) return icon;
  return match(CATEGORY_RULES, name) ?? (station === "BAR" ? "cup" : "rice");
}

/** Picture for a dish: its own pick, then its category's pick, then (as before) the category's name, an unambiguous word in its own name, the station, else a bowl. */
export function iconForItem(item: { name: string; icon?: string | null; categoryId?: string | null; station?: string | null }, categories: { id: string; name: string; icon?: string | null; station?: string | null }[]): FoodKind {
  if (isIconKey(item.icon)) return item.icon;
  const cat = item.categoryId ? categories.find((c) => c.id === item.categoryId) : undefined;
  if (isIconKey(cat?.icon)) return cat.icon;
  return match(CATEGORY_RULES, cat?.name) ?? match(DISH_RULES, item.name) ?? ((item.station ?? cat?.station) === "BAR" ? "cup" : "rice");
}

/** Ids of the categories whose icon no other category shares. Repeated icons tell nothing apart, so pills show only these. */
export function distinctIconIds(cats: { id: string; name?: string | null; icon?: string | null; station?: string | null }[]): Set<string> {
  const kinds = cats.map((c) => foodIcon(c.name, c.station, c.icon));
  // An icon the owner picked is shown even when another category looks alike.
  return new Set(cats.filter((c, i) => isIconKey(c.icon) || kinds.filter((k) => k === kinds[i]).length === 1).map((c) => c.id));
}
