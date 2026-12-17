export type FoodKind = "rice" | "noodle" | "cup" | "dessert";

const RULES: [RegExp, FoodKind][] = [
  [/เครื่องดื่ม|น้ำ|ชา|กาแฟ|นม|โซดา|เบียร์|ปั่น|สมูทตี้|โกโก้|คาเฟ่|drink|tea|coffee|beer|soda/i, "cup"],
  [/หวาน|ขนม|ไอศกรีม|ไอติม|เค้ก|เบเกอรี่|dessert|cake|ice/i, "dessert"],
  [/เส้น|ก๋วยเตี๋ยว|บะหมี่|ผัดไทย|ราดหน้า|สปาเกตตี|พาสต้า|มาม่า|noodle|pasta/i, "noodle"],
];
const match = (s?: string | null) => (s ? RULES.find(([re]) => re.test(s))?.[1] : undefined);

/** Picture kind for a category: by its name, else bar → cup, else a rice bowl. */
export function foodIcon(name?: string | null, station?: string | null): FoodKind {
  return match(name) ?? (station === "BAR" ? "cup" : "rice");
}

/** Picture kind for a dish: its category's name first, then its own name, then the station. */
export function iconForItem(item: { name: string; categoryId?: string | null; station?: string | null }, categories: { id: string; name: string; station?: string | null }[]): FoodKind {
  const cat = item.categoryId ? categories.find((c) => c.id === item.categoryId) : undefined;
  return match(cat?.name) ?? match(item.name) ?? ((item.station ?? cat?.station) === "BAR" ? "cup" : "rice");
}
