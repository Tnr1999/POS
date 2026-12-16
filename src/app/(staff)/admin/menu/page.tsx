import type { Metadata } from "next";
import { listBooths, listMenu } from "@/server/catalog";
import { requireRole } from "@/server/session";
import { baht } from "@/lib/money";
import { CategoryForm, DeleteCategory, DeleteItem, ItemForm } from "./MenuForms";

export const metadata: Metadata = { title: "เมนู" };
export const dynamic = "force-dynamic";

export default async function MenuAdmin() {
  await requireRole("OWNER");
  const [menu, booths] = await Promise.all([listMenu(), listBooths()]);
  const boothName = new Map(booths.map((b) => [b.id, b.name]));
  const groups = [
    ...menu.categories.map((c) => ({ ...c, items: menu.items.filter((i) => i.categoryId === c.id) })),
    { id: "", name: "ไม่มีหมวด", items: menu.items.filter((i) => !i.categoryId) },
  ].filter((g) => g.id !== "" || g.items.length > 0);

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 md:px-6">
      <h1 className="text-2xl md:text-3xl">เมนู</h1>

      <details className="mt-5 rounded-md border-[1.5px] border-ink bg-slip">
        <summary className="btn btn-quiet min-h-12 w-full cursor-pointer justify-start px-4 text-lg">+ เพิ่มเมนูใหม่</summary>
        <div className="border-t border-line p-4"><ItemForm categories={menu.categories} booths={booths} /></div>
      </details>

      <div className="mt-6 flex flex-wrap items-end gap-3 border-b border-line pb-5">
        <p className="label !mb-0 mr-auto">หมวดหมู่</p>
        <CategoryForm />
      </div>

      {groups.map((g) => (
        <section key={g.id || "none"} className="mt-8">
          <div className="flex items-center gap-3">
            <h2 className="text-xl">{g.name} <span className="num text-base text-ink-faint">{g.items.length}</span></h2>
            {g.id && <div className="ml-auto flex items-center gap-2"><CategoryForm category={g} /><DeleteCategory id={g.id} name={g.name} /></div>}
          </div>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {g.items.length === 0 && <li className="py-4 text-ink-faint">ยังไม่มีเมนูในหมวดนี้</li>}
            {g.items.map((it) => (
              <li key={it.id}>
                <details className="group">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-1 py-2 hover:bg-paper-deep/50 [&::-webkit-details-marker]:hidden">
                    <span className={`min-w-0 flex-1 ${it.active ? "" : "text-ink-faint line-through"}`}>{it.name}</span>
                    {it.boothId && boothName.has(it.boothId) && <span className="rounded-sm bg-mustard-wash px-1.5 text-xs font-bold">{boothName.get(it.boothId)}</span>}
                    {!it.active && <span className="rounded-sm bg-paper-deep px-1.5 text-xs font-bold">ปิดขาย</span>}
                    {it.trackStock && <span className={`num rounded-sm px-1.5 text-xs font-bold ${it.stock <= 3 ? "bg-chili-wash text-chili-deep" : "bg-herb-wash text-herb"}`}>สต็อก {it.stock}</span>}
                    <span className="num display">฿{baht(it.price)}</span>
                  </summary>
                  <div className="space-y-4 border-t border-dashed border-line bg-slip p-4">
                    <ItemForm categories={menu.categories} booths={booths} item={it} />
                    <DeleteItem id={it.id} name={it.name} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
