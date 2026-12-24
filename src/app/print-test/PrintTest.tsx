"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { renderBoothReceipt } from "@/lib/print/booth/render";
import { renderShopReceipt } from "@/lib/print/shop/render";
import { buildPassPrntUrl } from "@/lib/print/passprnt";
import type { Length, Side } from "@/lib/print/sample";

type BackKind = "A" | "B" | "C" | "none";
const BACKS: { k: BackKind; label: string; note: string }[] = [
  { k: "A", label: "A · หน้านี้ + ?b=A", note: "แอปอาจต่อผลท้ายลิงก์เอง (&…)" },
  { k: "B", label: "B · หน้านี้ + ?b=B&code=", note: "ถ้าแอปต่อเลขผลท้ายสุด จะได้ code=0" },
  { k: "C", label: "C · หน้านี้ + #b=C", note: "ลองแบบมี # เผื่อเบราว์เซอร์ตัดค่า" },
  { k: "none", label: "ไม่ใส่ back", note: "ดูว่าแอปค้างในแอปหรือไม่" },
];
const CODES: Record<string, string> = { "0": "พิมพ์สำเร็จ", "4": "ต่อเครื่องพิมพ์ไม่ได้", "5": "เครื่องพิมพ์ออฟไลน์", "7": "เครื่องพิมพ์ออฟไลน์", "3": "ข้อมูลยาวเกินไป" };

function whereAmI() {
  const ua = navigator.userAgent;
  const standalone = (navigator as unknown as { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;
  const browser = /CriOS/.test(ua) ? "Chrome (iPhone)" : /FxiOS/.test(ua) ? "Firefox (iPhone)" : /EdgiOS/.test(ua) ? "Edge (iPhone)" : /Safari/.test(ua) ? "Safari" : "ไม่ทราบ";
  return `${standalone ? "ไอคอนที่ปักไว้บนหน้าจอ" : "เบราว์เซอร์"} · ${browser}`;
}

export function PrintTest() {
  const [side, setSide] = useState<Side>("booth");
  const [len, setLen] = useState<Length>("short");
  const [back, setBack] = useState<BackKind>("A");
  const [made, setMade] = useState<{ key: string; png: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [where, setWhere] = useState("");
  const [ret, setRet] = useState<{ search: string; hash: string; ref: string } | null>(null);
  const [tried, setTried] = useState<string | null>(null);
  const [noApp, setNoApp] = useState(false);
  const hid = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setWhere(whereAmI());
      if (location.search || location.hash) setRet({ search: location.search, hash: location.hash, ref: document.referrer });
    }, 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    let live = true;
    (side === "booth" ? renderBoothReceipt(len) : renderShopReceipt(len)).then((u) => { if (live) { setMade({ key: `${side}-${len}`, png: u }); setErr(null); } }).catch((e) => { if (live) setErr(String(e)); });
    return () => { live = false; };
  }, [side, len]);
  const png = made && made.key === `${side}-${len}` ? made.png : null; // a picture of another bill is never shown

  const paper = side === "booth" ? 58 : 80;
  const url = useMemo(() => {
    if (!png || typeof location === "undefined") return null;
    const base = `${location.origin}/print-test`;
    const b = back === "A" ? `${base}?b=A` : back === "B" ? `${base}?b=B&code=` : back === "C" ? `${base}#b=C` : undefined;
    return buildPassPrntUrl({ png, paper, back: b, cut: side === "booth" ? "tearbar" : "partial" });
  }, [png, paper, back, side]);

  const print = () => {
    if (!url) return;
    hid.current = false;
    setNoApp(false);
    setTried(`ส่งบิลไปแอป Star PassPRNT (${side === "booth" ? "บูธ 58 มม." : "ร้าน 80 มม."} · บิล${len === "short" ? "สั้น" : "ยาว"} · back ${back})`);
    const onVis = () => { if (document.hidden) hid.current = true; };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onVis);
    setTimeout(() => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("pagehide", onVis); if (!hid.current) setNoApp(true); }, 3000);
    location.href = url;
  };

  const code = ret ? /(?:code|result|status|ret)=([^&]*)/.exec(ret.search + "&" + ret.hash.replace("#", ""))?.[1] ?? null : null;
  const btn = "btn min-h-12 whitespace-nowrap";
  const on = (v: boolean) => (v ? "btn-brand" : "");

  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-6">
      <h1 className="text-2xl font-bold">ลองพิมพ์บิลด้วยแอป Star PassPRNT</h1>
      <p className="mt-2 text-ink-soft">หน้าทดลอง ใช้บิลตัวอย่างเท่านั้น ไม่บันทึกอะไร ไม่เกี่ยวกับการขายจริง ลงแอปฟรี &quot;Star PassPRNT&quot; จาก App Store ก่อน และจับคู่เครื่องพิมพ์ Star ในแอปให้เรียบร้อย</p>

      {ret && (
        <section className="card mt-5 p-4" aria-live="polite">
          <h2 className="font-bold">กลับมาจากแอปแล้ว</h2>
          <p className="mt-1">{code !== null ? <>รหัสผล <b className="num">{code || "(ว่าง)"}</b> · {CODES[code] ?? "ไม่รู้จักรหัสนี้ ดูเอกสาร Star"}</> : "แอปไม่ได้ส่งรหัสผลมา (หรือเราอ่านไม่ออก) ดูค่าดิบด้านล่าง"}</p>
          <p className="mt-1 text-sm text-ink-soft">กลับมาใน: <b>{where || "…"}</b></p>
          <dl className="num mt-2 break-all text-sm text-ink-soft">
            <dt className="font-bold text-ink">query</dt><dd>{ret.search || "-"}</dd>
            <dt className="mt-1 font-bold text-ink">hash</dt><dd>{ret.hash || "-"}</dd>
            <dt className="mt-1 font-bold text-ink">referrer</dt><dd>{ret.ref || "-"}</dd>
          </dl>
        </section>
      )}

      <fieldset className="mt-6">
        <legend className="font-bold">เครื่องไหน</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" aria-pressed={side === "booth"} className={`${btn} ${on(side === "booth")}`} onClick={() => setSide("booth")}>บูธ · 58 มม. · แบบคิวเด่น</button>
          <button type="button" aria-pressed={side === "shop"} className={`${btn} ${on(side === "shop")}`} onClick={() => setSide("shop")}>ร้าน · 80 มม. · แบบแถบดำ</button>
        </div>
      </fieldset>
      <fieldset className="mt-4">
        <legend className="font-bold">บิล</legend>
        <div className="mt-2 flex gap-2">
          <button type="button" aria-pressed={len === "short"} className={`${btn} ${on(len === "short")}`} onClick={() => setLen("short")}>สั้น</button>
          <button type="button" aria-pressed={len === "long"} className={`${btn} ${on(len === "long")}`} onClick={() => setLen("long")}>ยาว</button>
        </div>
      </fieldset>
      <fieldset className="mt-4">
        <legend className="font-bold">ค่า back (กลับมาที่ไหน)</legend>
        <div className="mt-2 grid gap-2">
          {BACKS.map((x) => (
            <label key={x.k} className="flex min-h-12 items-start gap-3 rounded-xl bg-paper-deep px-3 py-2">
              <input type="radio" name="back" checked={back === x.k} onChange={() => setBack(x.k)} className="mt-1.5 h-5 w-5" />
              <span><b>{x.label}</b><span className="block text-sm text-ink-soft">{x.note}</span></span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-6 rounded-2xl bg-white p-3 shadow-[0_0_0_1px_var(--color-line)]">
        {png ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={png} alt={`ตัวอย่างบิล ${side === "booth" ? "บูธ" : "ร้าน"}`} className="mx-auto block" style={{ width: paper === 58 ? 288 : 360, maxWidth: "100%", imageRendering: "pixelated" }} />
        ) : err ? <p role="alert" className="text-chili-deep">วาดบิลไม่ได้: {err}</p> : <p className="py-10 text-center text-ink-faint">กำลังวาดบิล…</p>}
      </div>
      <p className="mt-2 text-sm text-ink-faint num">{png ? `รูปจริงกว้าง ${paper === 58 ? 384 : 576} จุด · ความยาวลิงก์ ${url?.length.toLocaleString("en-US")} ตัวอักษร` : ""}</p>

      <button type="button" className="btn btn-brand btn-lg mt-4 w-full whitespace-nowrap" onClick={print} disabled={!url}>ลองพิมพ์</button>
      {tried && <p className="mt-3 text-sm text-ink-soft">{tried}</p>}
      {noApp && (
        <p role="alert" className="mt-3 rounded-xl bg-chili-wash p-3 font-semibold text-chili-deep">
          แอปไม่เปิดขึ้น ต้องลงแอป <b>Star PassPRNT</b> (ฟรี) จาก App Store ก่อน แล้วลองกดอีกครั้ง ถ้าลงแล้วแต่ยังไม่เปิด ลองเปิดหน้านี้ใน Safari
        </p>
      )}
      <p className="mt-6 text-sm text-ink-faint">ลองกด &quot;ลองพิมพ์&quot; ทีละค่า back แล้วดูว่าแอปเปิดไหม และกลับมาที่ไอคอนที่ปักไว้ หรือไป Safari/Chrome หน้านี้จะบอกรหัสผลที่แอปส่งมา</p>
    </main>
  );
}
