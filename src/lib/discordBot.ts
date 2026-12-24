import { createPublicKey, verify } from "node:crypto";
import { baht } from "@/lib/money";

/** The rooms and who sees them. Members without any of these roles see none of them. */
export type RoomKind = "ALERT" | "SUMMARY" | "BOOTH" | "SHOP" | "SLIP" | "KITCHEN" | "BAR";
export const OWNER_ROLE = "เจ้าของ";
export const ROLES = [OWNER_ROLE, "ผู้จัดการ", "พนักงานขาย", "ครัว", "บาร์"] as const;
export type Category = "OWNER" | "SALES" | "BACK";
/** Rooms sit in three groups. Names carry an icon; `legacy` are the plain names earlier versions made, so pressing the setup button renames them instead of making twins. */
export const CATEGORIES: Record<Category, string> = { OWNER: "สำหรับเจ้าของ", SALES: "ยอดขาย", BACK: "หลังร้าน" };
export const ROOMS: { kind: RoomKind; name: string; legacy: readonly string[]; category: Category; topic: string; roles: readonly string[] }[] = [
  { kind: "ALERT", name: "🚨┃เตือนด่วน", legacy: ["เตือนด่วน"], category: "OWNER", topic: "ยกเลิกบิล เงินสดไม่ตรง ของใกล้หมด", roles: [OWNER_ROLE, "ผู้จัดการ"] },
  { kind: "SUMMARY", name: "📊┃สรุปยอด", legacy: ["สรุปยอด"], category: "OWNER", topic: "สรุปปิดยอดบูธและร้าน", roles: [OWNER_ROLE] },
  { kind: "BOOTH", name: "🍻┃ขายบูธ", legacy: ["ขายบูธ"], category: "SALES", topic: "บิลที่ขายที่บูธ", roles: [OWNER_ROLE, "ผู้จัดการ"] },
  { kind: "SHOP", name: "🍽️┃ขายร้าน", legacy: ["ขายร้าน"], category: "SALES", topic: "บิลที่ขายที่ร้าน", roles: [OWNER_ROLE, "ผู้จัดการ"] },
  { kind: "SLIP", name: "🧾┃สลิป", legacy: ["สลิป"], category: "SALES", topic: "ถ่ายสลิปโอนส่งที่นี่", roles: [OWNER_ROLE, "ผู้จัดการ", "พนักงานขาย"] },
  { kind: "KITCHEN", name: "🍳┃ครัว", legacy: ["kitchen"], category: "BACK", topic: "ออเดอร์เข้าครัว", roles: [OWNER_ROLE, "ครัว"] },
  { kind: "BAR", name: "🍸┃บาร์", legacy: ["bar"], category: "BACK", topic: "ออเดอร์เข้าบาร์", roles: [OWNER_ROLE, "บาร์"] },
];

const VIEW = 1 << 10, SEND = 1 << 11, HISTORY = 1 << 16, WEBHOOKS = 1 << 29;
/** Permission overwrites for a NEW room: everyone is shut out, the listed roles see it (and can post), and the bot keeps its own way in. */
export function overwritesFor(room: { roles: readonly string[] }, roleIds: Record<string, string>, guildId: string, botUserId: string) {
  return [
    { id: guildId, type: 0, allow: "0", deny: String(VIEW) },
    ...room.roles.filter((r) => roleIds[r]).map((r) => ({ id: roleIds[r], type: 0, allow: String(VIEW | SEND | HISTORY), deny: "0" })),
    { id: botUserId, type: 1, allow: String(VIEW | SEND | HISTORY | WEBHOOKS), deny: "0" },
  ];
}

export const COMMANDS = [
  { name: "ยอดวันนี้", type: 1, description: "ยอดขายวันนี้ แยกบูธกับร้าน", dm_permission: false },
  { name: "สต็อก", type: 1, description: "เครื่องดื่มที่เหลือ", dm_permission: false },
];

/** Discord signs every request (Ed25519 over timestamp + raw body). Anything that does not verify is refused. */
const SPKI_ED25519 = Buffer.from("302a300506032b6570032100", "hex");
export function verifySignature(publicKeyHex: string, signatureHex: string, timestamp: string, rawBody: string): boolean {
  try {
    if (!/^[0-9a-f]{64}$/i.test(publicKeyHex) || !/^[0-9a-f]{128}$/i.test(signatureHex) || !timestamp) return false;
    const key = createPublicKey({ key: Buffer.concat([SPKI_ED25519, Buffer.from(publicKeyHex, "hex")]), format: "der", type: "spki" });
    return verify(null, Buffer.from(timestamp + rawBody), key, Buffer.from(signatureHex, "hex"));
  } catch {
    return false;
  }
}

type Sales = { bills: number; total: number; byMethod: { method: string; total: number }[] };
const b = (n: number) => `฿${baht(n)}`;
const part = (s: Sales, m: string) => s.byMethod.find((x) => x.method === m)?.total ?? 0;
/** The numbers come from the same report as the app's report page; this only words them. */
export function salesText(day: string, booth: Sales, shop: Sales): string {
  const line = (name: string, s: Sales) =>
    `**${name}** ${s.bills} บิล · เงินสด ${b(part(s, "CASH"))} · เงินโอน ${b(part(s, "PROMPTPAY"))}${part(s, "CARD") ? ` · บัตร ${b(part(s, "CARD"))}` : ""} · รวม ${b(s.total)}`;
  return `ยอดวันนี้ ${day}\n${line("บูธ", booth)}\n${line("ร้าน", shop)}`;
}

export function stockText(rows: { name: string; stock: number; where: string | null }[], low: number): string {
  if (rows.length === 0) return "ยังไม่มีรายการที่นับสต็อก";
  const lines = rows.map((r) => `${r.stock <= 0 ? "🔴" : r.stock <= low ? "🟠" : "▫️"} ${r.name}${r.where ? ` (${r.where})` : ""} เหลือ ${r.stock}`);
  let out = "เครื่องดื่มที่เหลือ (น้อยสุดก่อน)\n";
  let n = 0;
  for (const l of lines) { if ((out + l).length > 1850) break; out += l + "\n"; n++; }
  return n < lines.length ? `${out}…และอีก ${lines.length - n} รายการ` : out.trimEnd();
}

/** Names as Discord may hand them back: no emoji variation marks, no stray spaces. */
export const normName = (s: string) => s.replace(/\uFE0F/g, "").trim();
/** The part after the icon bar: "🍻┃ขายบูธ" -> "ขายบูธ". */
const baseName = (s: string) => normName(s).split("┃").pop()!.trim();
/** Which room (if any) a channel name belongs to: its current name, its icon-less form, or a name an earlier version made. */
export function roomForChannel(name: string): (typeof ROOMS)[number] | undefined {
  const base = baseName(name);
  return ROOMS.find((r) => normName(r.name) === normName(name) || baseName(r.name) === base || r.legacy.includes(base));
}
