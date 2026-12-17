export type FoodKind = "rice" | "noodle" | "cup" | "dessert";

// Category names say "drinks" plainly, so they get loose keywords. Dish names do not: "น้ำปลา", "น้ำพริก", "ขนมจีน", "ชาม" are food,
// so a dish name only counts when the word is unambiguous.
const CATEGORY_RULES: [RegExp, FoodKind][] = [
  [/เครื่องดื่ม|น้ำ|ชา|กาแฟ|นม|โซดา|เบียร์|ปั่น|สมูทตี้|โกโก้|drink|tea|coffee|beer|soda/i, "cup"],
  [/หวาน|ขนม|ไอศกรีม|ไอติม|เค้ก|เบเกอรี่|dessert|cake|ice/i, "dessert"],
  [/เส้น|ก๋วยเตี๋ยว|บะหมี่|ผัดไทย|ราดหน้า|ขนมจีน|สปาเกตตี|พาสต้า|noodle|pasta/i, "noodle"],
];
const DISH_RULES: [RegExp, FoodKind][] = [
  [/เส้น|ก๋วยเตี๋ยว|บะหมี่|ผัดไทย|ราดหน้า|ขนมจีน|ผัดซีอิ๊ว|สปาเกตตี|พาสต้า|มาม่า/, "noodle"],
  [/ไอศกรีม|ไอติม|บัวลอย|ข้าวเหนียวมะม่วง|เค้ก|ลอดช่อง|ทับทิมกรอบ/, "dessert"],
  [/เบียร์|โซดา|ชาไทย|ชาเขียว|ชาเย็น|ชานม|กาแฟ|โกโก้|นมสด|นมเย็น|น้ำแข็ง|น้ำส้ม|น้ำมะนาว|น้ำเปล่า|ลาเต้|อเมริกาโน่|สมูทตี้|ปั่น/, "cup"],
];
const match = (rules: [RegExp, FoodKind][], s?: string | null) => (s ? rules.find(([re]) => re.test(s))?.[1] : undefined);

/** Picture kind for a category: by its name, else bar → cup, else a rice bowl. */
export function foodIcon(name?: string | null, station?: string | null): FoodKind {
  return match(CATEGORY_RULES, name) ?? (station === "BAR" ? "cup" : "rice");
}

/** Picture kind for a dish: its category's name first, then an unambiguous word in its own name, then the station, else a bowl. */
export function iconForItem(item: { name: string; categoryId?: string | null; station?: string | null }, categories: { id: string; name: string; station?: string | null }[]): FoodKind {
  const cat = item.categoryId ? categories.find((c) => c.id === item.categoryId) : undefined;
  return match(CATEGORY_RULES, cat?.name) ?? match(DISH_RULES, item.name) ?? ((item.station ?? cat?.station) === "BAR" ? "cup" : "rice");
}

/** Ids of the categories whose icon no other category shares. Repeated icons tell nothing apart, so pills show only these. */
export function distinctIconIds(cats: { id: string; name?: string | null; station?: string | null }[]): Set<string> {
  const kinds = cats.map((c) => foodIcon(c.name, c.station));
  return new Set(cats.filter((_, i) => kinds.filter((k) => k === kinds[i]).length === 1).map((c) => c.id));
}
