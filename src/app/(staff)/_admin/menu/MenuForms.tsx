"use client";

import { useState } from "react";
import { IconImage, STATION_TEXT } from "@/components/icons";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/forms";
import { satangToInput } from "@/lib/money";
import { optionsToText, readOptions } from "@/lib/options";
import { resizeForUpload } from "@/lib/resizeImage";
import { deleteCategoryAction, deleteItemAction, saveCategoryAction, saveItemAction, uploadMenuImageAction } from "../actions";

type Station = "KITCHEN" | "BAR";
type Cat = { id: string; name: string; station?: Station };
type Booth = { id: string; name: string };
type Item = { id: string; name: string; description: string | null; price: number; imageUrl: string | null; active: boolean; trackStock: boolean; stock: number; categoryId: string | null; station?: Station | null; boothId: string | null; options?: unknown };

/** Two-way pick of where a dish is made. Plain radios inside a `.seg`, so it works with the keyboard and posts with the form. */
function StationPick({ name, value, onChange, label, withDefault }: { name: string; value: string; onChange: (v: string) => void; label: string; withDefault?: boolean }) {
  const opts: [string, string][] = [...(withDefault ? ([["", "ตามหมวด"]] as [string, string][]) : []), ["KITCHEN", STATION_TEXT.KITCHEN], ["BAR", STATION_TEXT.BAR]];
  return (
    <div className="seg flex w-full" role="radiogroup" aria-label={label}>
      {opts.map(([v, text]) => (
        <label key={v} className={`flex-1 cursor-pointer justify-center text-center has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-[var(--color-focus)] ${value === v ? "!bg-slip !font-semibold !text-ink" : ""}`}>
          <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} className="sr-only" />
          {text}
        </label>
      ))}
    </div>
  );
}

export function CategoryForm({ category, withStation, extra }: { category?: Cat; withStation?: boolean; /** shown at the left of the button row (e.g. delete) */ extra?: React.ReactNode }) {
  const [station, setStation] = useState<string>(category?.station ?? "KITCHEN");
  const k = category?.id ?? "new";
  return (
    <ActionForm action={saveCategoryAction} className="space-y-3" resetOnSuccess={!category}>
      {category && <input type="hidden" name="id" value={category.id} />}
      <div>
        <label className={category ? "label" : "sr-only"} htmlFor={`cat-${k}`}>{category ? "ชื่อหมวด" : "ชื่อหมวดใหม่"}</label>
        <input id={`cat-${k}`} name="name" className="field w-full" defaultValue={category?.name} placeholder={category ? "" : "ชื่อหมวดใหม่ เช่น ของหวาน"} maxLength={40} required />
      </div>
      {withStation && <StationPick name="station" value={station} onChange={setStation} label={`สถานีของหมวด ${category?.name ?? "ใหม่"}`} />}
      {category ? (
        <div className="flex items-center gap-2">
          {extra}
          <SubmitButton className="btn btn-brand btn-sm ml-auto" pendingText="…">บันทึก</SubmitButton>
        </div>
      ) : (
        <SubmitButton className="btn btn-brand w-full" pendingText="…">เพิ่มหมวด</SubmitButton>
      )}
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
      className="btn btn-quiet btn-sm text-chili-deep"
      label="ลบเมนูนี้"
      title={`ลบ “${name}”?`}
      message="บิลเก่ายังเก็บชื่อและราคาเดิมไว้ครบ ไม่กระทบรายงาน ถ้าแค่ไม่อยากขายชั่วคราว ให้ปิดสวิตช์ “เปิดขาย” แทน"
      confirmLabel="ลบเมนู"
      onConfirm={() => deleteItemAction(id)}
    />
  );
}

/** Photo of a dish: pick or take one (shrunk in the browser, stored by the server), or paste a link. Both end up in the one `imageUrl` field. */
function ImageField({ k, itemId, url, setUrl, canUpload, busy, setBusy }: { k: string; itemId?: string; url: string; setUrl: (v: string) => void; canUpload: boolean; busy: boolean; setBusy: (b: boolean) => void }) {
  const [err, setErr] = useState("");
  const [broken, setBroken] = useState("");
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = ""; // picking the same photo again must still fire
    if (!f) return;
    setErr("");
    setBusy(true);
    try {
      const r = await resizeForUpload(f);
      if (!r.ok) { setErr(r.error); return; }
      const fd = new FormData();
      fd.set("file", r.blob, "photo");
      if (itemId) fd.set("menuId", itemId);
      const res = await uploadMenuImageAction(fd);
      if (res.ok) setUrl(res.url);
      else setErr(res.error);
    } catch {
      setErr("อัปโหลดรูปไม่สำเร็จ ลองใหม่อีกครั้ง");
    } finally {
      setBusy(false);
    }
  }
  const showImg = url && broken !== url;
  return (
    <div className="sm:col-span-2">
      <p className="label" id={`img-${k}`}>รูปอาหาร (ไม่บังคับ)</p>
      {canUpload && (
        <div className="flex items-center gap-3">
          <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line-strong bg-paper text-ink-faint" aria-hidden={!showImg}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {showImg ? <img src={url} alt="รูปเมนูที่เลือก" width={96} height={96} loading="lazy" className="h-full w-full object-cover" onError={() => setBroken(url)} /> : <IconImage width={32} height={32} aria-hidden="true" />}
          </div>
          <div className="flex min-w-0 flex-col items-start gap-2">
            <label className={`btn btn-sm cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-[var(--color-focus)] ${busy ? "pointer-events-none opacity-60" : ""}`}>
              <input type="file" accept="image/*" className="sr-only" onChange={pick} disabled={busy} aria-describedby={`imgs-${k}`} />
              {busy ? "กำลังอัปโหลด…" : url ? "เปลี่ยนรูป" : "เลือก / ถ่ายรูป"}
            </label>
            {url && !busy && <button type="button" className="btn btn-quiet btn-sm text-chili-deep" onClick={() => { setUrl(""); setErr(""); }}>ลบรูป</button>}
          </div>
        </div>
      )}
      <p id={`imgs-${k}`} role="status" aria-live="polite" className={`mt-1 text-sm ${err ? "font-semibold text-chili-deep" : "text-ink-faint"}`}>
        {err || (broken && broken === url ? "โหลดรูปจากลิงก์นี้ไม่ได้" : canUpload ? "ย่อรูปให้อัตโนมัติ ไม่เกิน 10 MB" : "")}
      </p>
      <label className="label mt-2" htmlFor={`i-${k}`}>{canUpload ? "หรือวางลิงก์รูป" : "ลิงก์รูป"}</label>
      <input id={`i-${k}`} name="imageUrl" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="field" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" maxLength={500} />
    </div>
  );
}

export function ItemForm({ area = "shop", categories, booths = [], item, defaultBoothId, onDone, canUpload = false }: { area?: "shop" | "event"; categories: Cat[]; booths?: Booth[]; item?: Item; defaultBoothId?: string; onDone?: () => void; canUpload?: boolean }) {
  const [imageUrl, setImageUrl] = useState(item?.imageUrl ?? "");
  const [busy, setBusy] = useState(false);
  const k = item?.id ?? "new";
  const [catId, setCatId] = useState(item?.categoryId ?? "");
  const [station, setStation] = useState<string>(item?.station ?? "");
  const cat = categories.find((c) => c.id === catId);
  const byCat = cat?.station ?? "KITCHEN";
  return (
    <ActionForm action={saveItemAction} className="grid gap-4 sm:grid-cols-2" resetOnSuccess={!item} onSuccess={() => { if (!item) setImageUrl(""); onDone?.(); }}>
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
        <select id={`c-${k}`} name="categoryId" className="field" value={catId} onChange={(e) => setCatId(e.target.value)}>
          <option value="">ไม่มีหมวด</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      {area === "shop" && (
        <div className="sm:col-span-2">
          <p className="label" id={`st-${k}`}>ทำที่สถานีไหน</p>
          <StationPick name="station" value={station} onChange={setStation} label="ทำที่สถานีไหน" withDefault />
          <p className="mt-1 text-sm text-ink-soft" aria-live="polite">
            {station === "" ? <>ตามหมวด{cat ? <> “{cat.name}”</> : " (ยังไม่เลือกหมวด)"} → {STATION_TEXT[byCat]}</> : <>กำหนดเอง → {STATION_TEXT[station as Station]} (ไม่ตามหมวด)</>}
          </p>
        </div>
      )}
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
      <ImageField k={k} itemId={item?.id} url={imageUrl} setUrl={setImageUrl} canUpload={canUpload} busy={busy} setBusy={setBusy} />
      {area === "event" && (
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`o-${k}`}>ตัวเลือกตอนขาย (ไม่บังคับ)</label>
          <textarea
            id={`o-${k}`} name="options" rows={3} className="field !min-h-24 py-3 font-mono text-base" spellCheck={false}
            defaultValue={optionsToText(readOptions(item?.options))}
            placeholder={"ความหวาน* : หวานปกติ | หวานน้อย | ไม่หวาน\nท็อปปิ้ง+ : ไข่มุก +10 | วิปครีม +15"}
          />
          <p className="mt-1 text-sm text-ink-faint">1 บรรทัด = 1 กลุ่ม แยกตัวเลือกด้วย | ใส่ + หรือ - ท้ายตัวเลือกเพื่อบวก/ลดราคา (บาท) เติม * หลังชื่อกลุ่มถ้าต้องเลือก เติม + ถ้าเลือกได้หลายอย่าง</p>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:col-span-2">
        <label className="flex min-h-12 items-center gap-3 rounded-md border border-line-strong bg-slip px-3">
          <input type="checkbox" name="active" defaultChecked={item?.active ?? true} className="h-6 w-6 shrink-0 accent-[var(--color-brand)]" /> เปิดขาย
        </label>
        <label className="flex min-h-12 items-center gap-3 rounded-md border border-line-strong bg-slip px-3">
          <input type="checkbox" name="trackStock" defaultChecked={item?.trackStock ?? false} className="h-6 w-6 shrink-0 accent-[var(--color-brand)]" /> ตัดสต็อก
        </label>
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`s-${k}`}>จำนวนในสต็อก (เมื่อเปิดตัดสต็อก)</label>
        <input id={`s-${k}`} name="stock" className="field num" inputMode="numeric" defaultValue={item?.trackStock ? item.stock : ""} placeholder="จำนวน" />
      </div>
      <div className="sticky bottom-0 -mx-4 border-t border-line bg-slip px-4 py-3 sm:col-span-2">
        <SubmitButton className="btn btn-brand w-full" disabled={busy}>{item ? "บันทึกการแก้ไข" : "เพิ่มเมนู"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
