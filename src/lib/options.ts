/**
 * Menu options for booth items ("ความหวาน", "ท็อปปิ้ง"...). Pure functions, shared by the
 * menu editor, the sell screen and the server.
 *
 * Stored on MenuItem.options as JSON. Money is satang. The owner edits it as plain text:
 *
 *   ความหวาน* : หวานปกติ | หวานน้อย | ไม่หวาน
 *   ท็อปปิ้ง+ : ไข่มุก +10 | วิปครีม +15
 *
 *   `*` after the name = must choose;  `+` = may choose more than one.
 *   A choice may end in +N or -N (baht) to change the price.
 */
export type OptionChoice = { name: string; delta: number };
export type OptionGroup = { name: string; required: boolean; multi: boolean; choices: OptionChoice[] };
export type Pick = { group: string; choice: string };

export const MAX_GROUPS = 6;
export const MAX_CHOICES = 12;
const MAX_NAME = 30;

export type ParseResult = { ok: true; groups: OptionGroup[] } | { ok: false; error: string };

export function parseOptionsText(text: string): ParseResult {
  const groups: OptionGroup[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > MAX_GROUPS) return { ok: false, error: `ตัวเลือกมีได้ไม่เกิน ${MAX_GROUPS} กลุ่ม` };

  for (const line of lines) {
    const cut = line.search(/[:：]/);
    if (cut < 1) return { ok: false, error: `บรรทัด “${line.slice(0, 30)}” ต้องมี : คั่นระหว่างชื่อกลุ่มกับตัวเลือก` };
    let head = line.slice(0, cut).trim();
    const required = /[*＊]/.test(head);
    const multi = head.includes("+");
    head = head.replace(/[*＊+]/g, "").trim();
    if (!head || head.length > MAX_NAME) return { ok: false, error: `ชื่อกลุ่มต้องมี 1–${MAX_NAME} ตัวอักษร` };
    if (groups.some((g) => g.name === head)) return { ok: false, error: `มีกลุ่ม “${head}” ซ้ำกัน` };

    const parts = line.slice(cut + 1).split("|").map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) return { ok: false, error: `กลุ่ม “${head}” ยังไม่มีตัวเลือก` };
    if (parts.length > MAX_CHOICES) return { ok: false, error: `กลุ่ม “${head}” มีตัวเลือกได้ไม่เกิน ${MAX_CHOICES} อย่าง` };

    const choices: OptionChoice[] = [];
    for (const part of parts) {
      const m = /^(.*?)\s*([+-]\s*\d+(?:\.\d{1,2})?)?$/.exec(part);
      const name = (m?.[1] ?? "").trim();
      if (!name || name.length > MAX_NAME) return { ok: false, error: `ชื่อตัวเลือก “${part.slice(0, 30)}” ไม่ถูกต้อง` };
      if (choices.some((c) => c.name === name)) return { ok: false, error: `ตัวเลือก “${name}” ซ้ำในกลุ่ม “${head}”` };
      const delta = m?.[2] ? Math.round(Number(m[2].replace(/\s+/g, "")) * 100) : 0;
      if (Math.abs(delta) > 1_000_000) return { ok: false, error: `ราคาของ “${name}” สูงเกินไป` };
      choices.push({ name, delta });
    }
    groups.push({ name: head, required, multi, choices });
  }
  return { ok: true, groups };
}

const baht = (satang: number) => String(satang / 100);

export function optionsToText(groups: OptionGroup[]): string {
  return groups
    .map((g) => `${g.name}${g.required ? "*" : ""}${g.multi ? "+" : ""} : ` +
      g.choices.map((c) => (c.delta === 0 ? c.name : `${c.name} ${c.delta > 0 ? "+" : "-"}${baht(Math.abs(c.delta))}`)).join(" | "))
    .join("\n");
}

/** Defensive read of the JSON column: anything malformed counts as "no options". */
export function readOptions(json: unknown): OptionGroup[] {
  if (!Array.isArray(json)) return [];
  const out: OptionGroup[] = [];
  for (const g of json) {
    if (!g || typeof g !== "object") continue;
    const { name, required, multi, choices } = g as Record<string, unknown>;
    if (typeof name !== "string" || !Array.isArray(choices)) continue;
    const cs = choices.flatMap((c) => {
      const o = c as Record<string, unknown> | null;
      return o && typeof o.name === "string" && Number.isInteger(o.delta) ? [{ name: o.name, delta: o.delta as number }] : [];
    });
    if (cs.length) out.push({ name, required: required === true, multi: multi === true, choices: cs });
  }
  return out;
}

export class OptionError extends Error {}

/**
 * Check the customer's picks against the item's groups and work out what they add to the price.
 * Throws OptionError (a message fit for the screen) when a pick is unknown, doubled, over the limit or missing.
 */
export function resolvePicks(groups: OptionGroup[], picks: Pick[]): { delta: number; label: string } {
  if (picks.length > 0 && groups.length === 0) throw new OptionError("เมนูนี้ไม่มีตัวเลือก");
  const chosen = new Map<string, Set<string>>();
  for (const p of picks) {
    const g = groups.find((x) => x.name === p.group);
    if (!g || !g.choices.some((c) => c.name === p.choice)) throw new OptionError("ตัวเลือกเปลี่ยนไปแล้ว ลองเลือกใหม่");
    const set = chosen.get(g.name) ?? new Set<string>();
    if (set.has(p.choice)) throw new OptionError("เลือกตัวเลือกซ้ำ");
    set.add(p.choice);
    chosen.set(g.name, set);
  }
  let delta = 0;
  const labels: string[] = [];
  for (const g of groups) {
    const set = chosen.get(g.name);
    if (!set || set.size === 0) {
      if (g.required) throw new OptionError(`เลือก “${g.name}” ก่อน`);
      continue;
    }
    if (!g.multi && set.size > 1) throw new OptionError(`“${g.name}” เลือกได้อย่างเดียว`);
    for (const c of g.choices) if (set.has(c.name)) { delta += c.delta; labels.push(c.name); }
  }
  return { delta, label: labels.join(" · ") };
}
