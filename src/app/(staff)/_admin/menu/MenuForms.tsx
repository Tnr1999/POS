"use client";

import { ActionForm, ConfirmButton, SubmitButton } from "@/components/forms";
import { satangToInput } from "@/lib/money";
import { optionsToText, readOptions } from "@/lib/options";
import { deleteCategoryAction, deleteItemAction, saveCategoryAction, saveItemAction } from "../actions";

type Cat = { id: string; name: string };
type Booth = { id: string; name: string };
type Item = { id: string; name: string; description: string | null; price: number; imageUrl: string | null; active: boolean; trackStock: boolean; stock: number; categoryId: string | null; boothId: string | null; options?: unknown };

export function CategoryForm({ category }: { category?: Cat }) {
  return (
    <ActionForm action={saveCategoryAction} className="flex items-end gap-2" resetOnSuccess={!category}>
      {category && <input type="hidden" name="id" value={category.id} />}
      <div>
        <label className="sr-only" htmlFor={`cat-${category?.id ?? "new"}`}>{category ? "ชื่อหมวด" : "หมวดใหม่"}</label>
        <input id={`cat-${category?.id ?? "new"}`} name="name" className="field w-44" defaultValue={category?.name} placeholder={category ? "" : "ชื่อหมวดใหม่"} maxLength={40} required />
      </div>
      <SubmitButton className="btn btn-sm" pendingText="…">{category ? "เปลี่ยนชื่อ" : "เพิ่มหมวด"}</SubmitButton>
    </ActionForm>
  );
}

export function DeleteCategory({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmButton
      className="btn btn-quiet btn-sm"
      label="ลบหมวด"
      title={`ลบหมวด “${name}”?`}
      message="เมนูในหมวดนี้จะไม่ถูกลบ แต่จะไปอยู่ในกลุ่ม “ไม่มีหมวด”"
      confirmLabel="ลบหมวด"
      onConfirm={() => deleteCategoryAction(id)}
    />
  );
}

export function DeleteItem({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmButton
      className="btn btn-quiet btn-sm"
      label="ลบเมนูนี้"
      title={`ลบ “${name}”?`}
      message="บิลเก่ายังเก็บชื่อและราคาเดิมไว้ครบ ไม่กระทบรายงาน ถ้าแค่ไม่อยากขายชั่วคราว ให้เอาติ๊ก “เปิดขาย” ออกแทน"
      confirmLabel="ลบเมนู"
      onConfirm={() => deleteItemAction(id)}
    />
  );
}

export function ItemForm({ area = "shop", categories, booths = [], item, defaultBoothId }: { area?: "shop" | "event"; categories: Cat[]; booths?: Booth[]; item?: Item; defaultBoothId?: string }) {
  const k = item?.id ?? "new";
  return (
    <ActionForm action={saveItemAction} className="grid gap-3 sm:grid-cols-2" resetOnSuccess={!item}>
      {item && <input type="hidden" name="id" value={item.id} />}
      <input type="hidden" name="area" value={area} />
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`n-${k}`}>ชื่อเมนู</label>
        <input id={`n-${k}`} name="name" className="field" defaultValue={item?.name} maxLength={60} required />
      </div>
      <div>
        <label className="label" htmlFor={`p-${k}`}>ราคา (บาท)</label>
        <input id={`p-${k}`} name="price" className="field num" inputMode="decimal" defaultValue={item ? satangToInput(item.price) : ""} placeholder="65" required />
      </div>
      <div>
        <label className="label" htmlFor={`c-${k}`}>หมวด</label>
        <select id={`c-${k}`} name="categoryId" className="field" defaultValue={item?.categoryId ?? ""}>
          <option value="">ไม่มีหมวด</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      {area === "event" && (
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`b-${k}`}>ขายที่บูธ</label>
          <select id={`b-${k}`} name="boothId" className="field" defaultValue={item?.boothId ?? defaultBoothId ?? ""} required>
            <option value="" disabled>เลือกบูธ…</option>
            {booths.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
      )}
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`d-${k}`}>คำอธิบายสั้น ๆ (ไม่บังคับ)</label>
        <input id={`d-${k}`} name="description" className="field" defaultValue={item?.description ?? ""} maxLength={200} placeholder="เช่น เผ็ดกลาง ราดไข่ดาว" />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`i-${k}`}>ลิงก์รูป (ไม่บังคับ)</label>
        <input id={`i-${k}`} name="imageUrl" type="url" className="field" defaultValue={item?.imageUrl ?? ""} placeholder="https://…" maxLength={500} />
      </div>
      {area === "event" && (
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`o-${k}`}>ตัวเลือกตอนขาย (ไม่บังคับ)</label>
          <textarea
            id={`o-${k}`} name="options" rows={3} className="field !min-h-24 py-3 font-mono text-[.95rem]" spellCheck={false}
            defaultValue={optionsToText(readOptions(item?.options))}
            placeholder={"ความหวาน* : หวานปกติ | หวานน้อย | ไม่หวาน\nท็อปปิ้ง+ : ไข่มุก +10 | วิปครีม +15"}
          />
          <p className="mt-1 text-sm text-ink-faint">1 บรรทัด = 1 กลุ่ม แยกตัวเลือกด้วย | ใส่ + หรือ - ท้ายตัวเลือกเพื่อบวก/ลดราคา (บาท) เติม * หลังชื่อกลุ่มถ้าต้องเลือก เติม + ถ้าเลือกได้หลายอย่าง</p>
        </div>
      )}
      <label className="flex min-h-12 items-center gap-3">
        <input type="checkbox" name="active" defaultChecked={item?.active ?? true} className="h-6 w-6 accent-[var(--color-brand)]" /> เปิดขาย
      </label>
      <div className="flex items-center gap-3">
        <label className="flex min-h-12 items-center gap-3">
          <input type="checkbox" name="trackStock" defaultChecked={item?.trackStock ?? false} className="h-6 w-6 accent-[var(--color-brand)]" /> ตัดสต็อก
        </label>
        <div className="flex-1">
          <label className="sr-only" htmlFor={`s-${k}`}>จำนวนในสต็อก</label>
          <input id={`s-${k}`} name="stock" className="field num" inputMode="numeric" defaultValue={item?.trackStock ? item.stock : ""} placeholder="จำนวน" />
        </div>
      </div>
      <div className="sm:col-span-2">
        <SubmitButton className="btn btn-ink">{item ? "บันทึกการแก้ไข" : "เพิ่มเมนู"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
