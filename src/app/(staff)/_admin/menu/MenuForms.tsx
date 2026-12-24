"use client";

import { useState } from "react";
import { IconEdit, IconImage, STATION_TEXT } from "@/components/icons";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/forms";
import { satangToInput } from "@/lib/money";
import { optionsToText, readOptions } from "@/lib/options";
import { resizeForUpload } from "@/lib/resizeImage";
import { foodIcon, iconForItem } from "@/lib/foodIcon";
import { IconPicker } from "./IconPicker";
import { deleteCategoryAction, deleteItemAction, saveCategoryAction, saveItemAction, uploadMenuImageAction } from "../actions";

type Station = "KITCHEN" | "BAR";
type Cat = { id: string; name: string; icon?: string | null; station?: Station };
type Booth = { id: string; name: string };
type Item = { id: string; name: string; description: string | null; price: number; imageUrl: string | null; icon?: string | null; active: boolean; trackStock: boolean; stock: number; categoryId: string | null; station?: Station | null; boothId: string | null; options?: unknown };

/** Two-way pick of where a dish is made. Plain radios inside a `.seg`, so it works with the keyboard and posts with the form. */
function StationPick({ name, value, onChange, label, withDefault }: { name: string; value: string; onChange: (v: string) => void; label: string; withDefault?: boolean }) {
  const opts: [string, string][] = [...(withDefault ? ([["", "ตามหมวด"]] as [string, string][]) : []), ["KITCHEN", STATION_TEXT.KITCHEN], ["BAR", STATION_TEXT.BAR]];
  return (
    <div className="seg !flex w-full flex-wrap" role="radiogroup" aria-label={label}>
      {opts.map(([v, text]) => (
        <label key={v} className={`min-w-fit flex-1 basis-0 cursor-pointer justify-center !px-3 text-center has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-[var(--color-focus)] ${value === v ? "!bg-slip !font-semibold !text-ink" : ""}`}>
          <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} className="sr-only" />
          {text}
        </label>
      ))}
    </div>
  );
}

export function CategoryForm({ category, withStation, extra }: { category?: Cat; withStation?: boolean; /** shown at the left of the button row (e.g. delete) */ extra?: React.ReactNode }) {
  const [station, setStation] = useState<string>(category?.station ?? "KITCHEN");
  const [icon, setIcon] = useState<string>(category?.icon ?? "");
  const [typed, setTyped] = useState(category?.name ?? "");
  const k = category?.id ?? "new";
  return (
    <ActionForm action={saveCategoryAction} className="space-y-3" resetOnSuccess={!category} onSuccess={() => { if (!category) { setIcon(""); setTyped(""); } }}>
      {category && <input type="hidden" name="id" value={category.id} />}
      <div>
        <label className={category ? "label" : "sr-only"} htmlFor={`cat-${k}`}>{category ? "ชื่อหมวด" : "ชื่อหมวดใหม่"}</label>
        <input id={`cat-${k}`} name="name" className="field w-full" defaultValue={category?.name} placeholder={category ? "" : "ชื่อหมวดใหม่ เช่น ของหวาน"} maxLength={40} required onChange={(e) => setTyped(e.target.value)} />
      </div>
      <IconPicker value={icon} onChange={setIcon} label="ไอคอนของหมวด" emptyLabel="ให้ระบบเลือกให้ตามชื่อ" fallback={foodIcon(typed, withStation ? station : null)} />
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

/** Photo of a dish: pick or take one (shrunk in the browser, stored by the server), or paste a link instead. Both end up in the one `imageUrl` field. */
function ImageField({ k, itemId, url, setUrl, canUpload, busy, setBusy }: { k: string; itemId?: string; url: string; setUrl: (v: string) => void; canUpload: boolean; busy: boolean; setBusy: (b: boolean) => void }) {
  const [err, setErr] = useState("");
  const [last, setLast] = useState<File | null>(null);
  const [broken, setBroken] = useState("");
  const [removed, setRemoved] = useState<string | null>(null); // the photo just taken off, kept so "เลิกทำ" can bring it back
  const [showUrl, setShowUrl] = useState(false);

  async function send(f: File) {
    setErr("");
    setRemoved(null);
    setLast(f);
    setBusy(true);
    try {
      const r = await resizeForUpload(f);
      if (!r.ok) { setErr(r.error); return; }
      const fd = new FormData();
      fd.set("file", r.blob, "photo");
      if (itemId) fd.set("menuId", itemId);
      const res = await uploadMenuImageAction(fd);
      if (res.ok) { setUrl(res.url); setLast(null); } else setErr(res.error);
    } catch {
      setErr("อัปโหลดรูปไม่สำเร็จ ลองใหม่อีกครั้ง");
    } finally {
      setBusy(false);
    }
  }
  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = ""; // picking the same photo again must still fire
    if (f) void send(f);
  }
  const showImg = !!url && broken !== url;
  const fileInput = <input type="file" accept="image/*" className="sr-only" onChange={pick} disabled={busy} />;
  const focusRing = "has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-[var(--color-focus)]";
  const urlOpen = showUrl || (!canUpload && !showImg); // a picture shows as a picture; the raw link only when asked for (or when there is nothing to show)
  return (
    <div className="sm:col-span-2">
      <p className="label">รูปเมนู</p>
      {canUpload && (
        <div>
          <div className="flex items-start gap-3">
          <div className="relative aspect-[4/3] w-[8.25rem] shrink-0 overflow-hidden rounded-xl border border-line-strong bg-paper-deep sm:w-[8.25rem]">
            {busy ? (
              <div className="absolute inset-0 grid place-content-center gap-3 px-8 text-center" role="status">
                <p className="font-semibold">กำลังอัปโหลด…</p>
                <div className="indet h-1.5 w-40 overflow-hidden rounded-full bg-line-strong" aria-hidden="true"><span className="block h-full w-1/3 rounded-full bg-brand" /></div>
              </div>
            ) : err ? (
              <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 px-4 text-center">
                <p role="alert" className="text-sm font-semibold text-chili-deep">{err}</p>
                <div className="flex flex-wrap justify-center gap-2">
                  {last && <button type="button" className="btn btn-sm" onClick={() => void send(last)}>ลองใหม่</button>}
                  <label className={`btn btn-sm cursor-pointer ${focusRing}`}>{fileInput}เลือกรูปอื่น</label>
                </div>
              </div>
            ) : showImg ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt="รูปเมนูที่เลือก" width={420} height={315} loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={() => setBroken(url)} />
            ) : (
              <label className={`absolute inset-0 grid cursor-pointer place-content-center justify-items-center gap-2 border-2 border-dashed border-line-strong text-center text-ink-soft ${focusRing}`}>
                {fileInput}
                <IconImage width={32} height={32} aria-hidden="true" className="text-ink-faint" />
                <span className="font-semibold text-ink">{url ? "โหลดรูปไม่ได้ · เลือกรูปใหม่" : "เลือก / ถ่ายรูป"}</span>
                <span className="text-sm">ย่อให้อัตโนมัติ ไม่เกิน 10 MB</span>
              </label>
            )}
          </div>
          {url && !busy && !err && (
            <div className="grid min-w-0 flex-1 gap-2">
              <label className={`btn cursor-pointer ${focusRing}`}>{fileInput}<IconEdit width={18} height={18} aria-hidden="true" /> เปลี่ยนรูป</label>
              <button type="button" className="btn !border-chili !text-chili-deep" onClick={() => { setRemoved(url); setUrl(""); }}>ลบรูป</button>
            </div>
          )}
          </div>
          {removed && !url && !busy && (
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-soft" role="status">
              ลบรูปแล้ว (มีผลเมื่อกดบันทึก)
              <button type="button" className="btn btn-sm" onClick={() => { setUrl(removed); setRemoved(null); }}>เลิกทำ</button>
            </p>
          )}
          {!urlOpen && (
            <button type="button" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-brand-deep underline underline-offset-2" onClick={() => setShowUrl(true)}>ใช้ลิงก์รูปแทน</button>
          )}
        </div>
      )}
      {!canUpload && showImg && (
        <div className="flex items-start gap-3">
          <div className="relative aspect-[4/3] w-[8.25rem] shrink-0 overflow-hidden rounded-xl border border-line-strong bg-paper-deep">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="รูปเมนูที่เลือก" width={420} height={315} loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={() => setBroken(url)} />
          </div>
          <div className="grid min-w-0 flex-1 gap-2">
            <button type="button" className="btn" onClick={() => setShowUrl(true)}><IconEdit width={18} height={18} aria-hidden="true" /> เปลี่ยนรูป</button>
            <button type="button" className="btn !border-chili !text-chili-deep" onClick={() => { setRemoved(url); setUrl(""); }}>ลบรูป</button>
          </div>
        </div>
      )}
      {urlOpen && (
        <div className={canUpload ? "mt-2" : ""}>
          <label className="label" htmlFor={`i-${k}`}>{canUpload ? "ลิงก์รูป" : "ลิงก์รูป (ไม่บังคับ)"}</label>
          <input id={`i-${k}`} name="imageUrl" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="field" value={url} onChange={(e) => { setUrl(e.target.value); setErr(""); }} placeholder="https://…" maxLength={500} />
        </div>
      )}
      {!urlOpen && <input type="hidden" name="imageUrl" value={url} />}
    </div>
  );
}

export function ItemForm({ area = "shop", categories, booths = [], item, defaultBoothId, onDone, canUpload = false }: { area?: "shop" | "event"; categories: Cat[]; booths?: Booth[]; item?: Item; defaultBoothId?: string; onDone?: () => void; canUpload?: boolean }) {
  const [imageUrl, setImageUrl] = useState(item?.imageUrl ?? "");
  const [busy, setBusy] = useState(false);
  const k = item?.id ?? "new";
  const [catId, setCatId] = useState(item?.categoryId ?? "");
  const [station, setStation] = useState<string>(item?.station ?? "");
  const [icon, setIcon] = useState<string>(item?.icon ?? "");
  const [typedName, setTypedName] = useState(item?.name ?? "");
  const cat = categories.find((c) => c.id === catId);
  const byCat = cat?.station ?? "KITCHEN";
  return (
    <ActionForm action={saveItemAction} className="grid gap-4 sm:grid-cols-2" resetOnSuccess={!item} onSuccess={() => { if (!item) { setImageUrl(""); setIcon(""); setTypedName(""); } onDone?.(); }}>
      {item && <input type="hidden" name="id" value={item.id} />}
      <input type="hidden" name="area" value={area} />
      <ImageField k={k} itemId={item?.id} url={imageUrl} setUrl={setImageUrl} canUpload={canUpload} busy={busy} setBusy={setBusy} />
      <div className="sm:col-span-2">
        <IconPicker
          value={icon} onChange={setIcon} label="ไอคอนแทนรูป" emptyLabel={cat ? `ตามหมวด “${cat.name}”` : "ให้ระบบเลือกให้"}
          fallback={iconForItem({ name: typedName, icon: null, categoryId: catId || null, station: station || null }, categories)}
          hint="แสดงเมื่อเมนูนี้ไม่มีรูปถ่าย (ถ้ามีรูป จะใช้รูป)"
        />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`n-${k}`}>ชื่อเมนู</label>
        <input id={`n-${k}`} name="name" className="field" defaultValue={item?.name} maxLength={60} required onChange={(e) => setTypedName(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor={`p-${k}`}>ราคา (บาท)</label>
        <div className="relative"><span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden="true">฿</span><input id={`p-${k}`} name="price" className="field num !pl-9" inputMode="decimal" defaultValue={item ? satangToInput(item.price) : ""} placeholder="65" required /></div>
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
      <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
        <SwitchField name="active" label="เปิดขาย" hint="ปิดไว้ ลูกค้าและหน้าขายจะไม่เห็น" defaultChecked={item?.active ?? true} />
        <SwitchField name="trackStock" label="นับสต็อก" hint="ขายแล้วตัดจำนวนให้เอง" defaultChecked={item?.trackStock ?? false} />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`s-${k}`}>จำนวนในสต็อก (เมื่อเปิดตัดสต็อก)</label>
        <input id={`s-${k}`} name="stock" className="field num" inputMode="numeric" defaultValue={item?.trackStock ? item.stock : ""} placeholder="จำนวน" />
      </div>
      <div className="sticky bottom-0 -mx-4 border-t border-line bg-slip px-4 py-3 sm:col-span-2">
        <div className="flex gap-2">
          {onDone && <button type="button" className="btn" onClick={onDone}>ยกเลิก</button>}
          <SubmitButton className="btn btn-brand min-w-0 flex-1" disabled={busy}>{item ? "บันทึก" : "เพิ่มเมนู"}</SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}

/** A form switch: still a named checkbox underneath (so the save action reads it as before), drawn as a track and thumb. */
function SwitchField({ name, label, hint, defaultChecked }: { name: string; label: string; hint: string; defaultChecked: boolean }) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-line bg-slip px-3.5 py-2">
      <span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span><span className="block text-[0.8125rem] text-ink-faint">{hint}</span></span>
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="peer sr-only" />
      <span className="relative h-7 w-12 shrink-0 rounded-full bg-line-strong transition-colors peer-checked:bg-herb peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-[var(--color-focus)] after:absolute after:left-0.5 after:top-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5" aria-hidden="true" />
    </label>
  );
}
