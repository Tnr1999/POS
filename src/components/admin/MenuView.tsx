import { letterOf } from "@/lib/letter";
import { CategoryForm, DeleteCategory, DeleteItem, ItemForm } from "@/app/(staff)/_admin/menu/MenuForms";
import { PageHeader, Section } from "@/components/PageHeader";
import { IconMenu, IconPlus } from "@/components/icons";
import { baht } from "@/lib/money";
import { listBooths, listMenu } from "@/server/catalog";

type Item = Awaited<ReturnType<typeof listMenu>>["items"][number];

function Row({ it, area, menu, booths }: { it: Item; area: "shop" | "event"; menu: Awaited<ReturnType<typeof listMenu>>; booths: Awaited<ReturnType<typeof listBooths>> }) {
  return (
    <li>
      <details className="group">
        <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 px-4 py-2 hover:bg-paper-deep/60 [&::-webkit-details-marker]:hidden">
          {it.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={it.imageUrl} alt="" width={44} height={44} loading="lazy" className="h-11 w-11 shrink-0 rounded-lg bg-paper-deep object-cover" />
          ) : (
            <span className="display grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-brand-wash text-lg text-brand" aria-hidden="true">{letterOf(it.name)}</span>
          )}
          <span className="min-w-0 flex-1">
            <span className={`block truncate font-medium ${it.active ? "" : "text-ink-faint line-through"}`}>{it.name}</span>
            <span className="flex flex-wrap gap-1.5 pt-0.5">
              {!it.active && <span className="rounded-full bg-paper-deep px-2 py-0.5 text-xs font-semibold text-ink-soft">ปิดขาย</span>}
              {it.trackStock && <span className={`num rounded-full px-2 py-0.5 text-xs font-semibold ${it.stock <= 3 ? "bg-chili-wash text-chili-deep" : "bg-herb-wash text-herb"}`}>สต็อก {it.stock}</span>}
            </span>
          </span>
          <span className="num display text-lg">฿{baht(it.price)}</span>
          <span className="text-ink-faint transition-transform group-open:rotate-90" aria-hidden="true">›</span>
        </summary>
        <div className="space-y-4 border-t border-line bg-paper p-4">
          <ItemForm area={area} categories={menu.categories} booths={booths} item={it} />
          <DeleteItem id={it.id} name={it.name} />
        </div>
      </details>
    </li>
  );
}

/** Menu admin for one area: the restaurant's own menu, or the booths' menus (grouped by booth). */
export async function MenuView({ area }: { area: "shop" | "event" }) {
  const [menu, booths] = await Promise.all([listMenu(), area === "event" ? listBooths() : Promise.resolve([])]);
  const items = menu.items.filter((i) => (area === "shop" ? i.boothId === null : i.boothId !== null));
  const groups = area === "shop"
    ? [
        ...menu.categories.map((c) => ({ key: c.id, name: c.name, cat: c, items: items.filter((i) => i.categoryId === c.id) })),
        { key: "none", name: "ไม่มีหมวด", cat: null, items: items.filter((i) => !i.categoryId) },
      ].filter((g) => g.cat || g.items.length > 0)
    : booths.map((b) => ({ key: b.id, name: `บูธ${b.name.replace(/^บูธ/, "")}`, cat: null, items: items.filter((i) => i.boothId === b.id) }));

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 md:px-6">
      <PageHeader
        title={area === "shop" ? "เมนูร้านอาหาร" : "เมนูของบูธ"}
        back={{ href: `/${area}/manage`, label: "จัดการ" }}
        icon={<IconMenu />}
        hint={area === "shop" ? "เมนูที่โต๊ะสั่ง และที่ลูกค้าเห็นเมื่อสแกน QR" : "แต่ละบูธมีเมนูของตัวเอง เมนูหนึ่งรายการอยู่ได้บูธเดียว"}
      />

      {area === "event" && booths.length === 0 ? (
        <p className="card px-4 py-10 text-center text-ink-faint">ยังไม่มีบูธ ไปสร้างบูธที่หน้า “บูธ” ก่อน แล้วค่อยเพิ่มเมนู</p>
      ) : (
        <details className="card overflow-hidden">
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 font-semibold [&::-webkit-details-marker]:hidden">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand text-onbrand" aria-hidden="true"><IconPlus width={20} height={20} /></span> เพิ่มเมนูใหม่
          </summary>
          <div className="border-t border-line bg-paper p-4"><ItemForm area={area} categories={menu.categories} booths={booths} /></div>
        </details>
      )}

      <Section title="หมวดหมู่" aside={<CategoryForm />}>
        <p className="text-sm text-ink-faint">ใช้ร่วมกันทั้งเมนูร้านและเมนูบูธ{area === "event" ? " (หมวดมีผลเมื่อบูธมีมากกว่า 1 หมวด)" : ""}</p>
        {menu.categories.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {menu.categories.map((c) => (
              <li key={c.id} className="flex items-center gap-2 rounded-xl border border-line bg-slip p-2 pl-3">
                <CategoryForm category={c} /><DeleteCategory id={c.id} name={c.name} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      {groups.map((g) => (
        <Section key={g.key} title={g.name} aside={<span className="num text-sm text-ink-faint">{g.items.length} รายการ</span>}>
          <ul className="card divide-y divide-line overflow-hidden">
            {g.items.length === 0 && <li className="px-4 py-5 text-ink-faint">ยังไม่มีเมนูในกลุ่มนี้</li>}
            {g.items.map((it) => <Row key={it.id} it={it} area={area} menu={menu} booths={booths} />)}
          </ul>
        </Section>
      ))}
    </main>
  );
}
